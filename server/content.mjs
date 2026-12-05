// Дисциплины, уроки, задания, работы студентов и прогресс.
import {pool, tx} from './db.mjs';
import {archiveLesson,archiveTask} from './archive-content.mjs';
import {canAutoGrade, gradeQuiz, validateQuizAnswers} from './auto-grade.mjs';
import {canonicalMediaUrl,clientMediaUrl,clientStages,canAttachLessonMedia,canAttachSubmissionMedia} from './media-access.mjs';
import {fail, send, sendError, routePath, currentUser, originOK, readJSON} from './http.mjs';

/* ---------- Подписи статусов (в БД — латиница, в интерфейсе — русский) ---------- */
const LESSON_STATUS = {draft: 'Черновик', published: 'Опубликован'};
const TASK_STATUS = {draft: 'Черновик', active: 'Активно'};
const SUBMISSION_STATUS = {pending: 'На проверке', reviewed: 'Проверено', revision: 'На доработку'};
const QUESTION_TYPES = ['Тест', 'Развернутый ответ', '3D-модель'];

/* ---------- Проверка входных данных ---------- */
const text = (value, max, {required = false, label = 'Поле'} = {}) => {
  const s = typeof value === 'string' ? value.trim() : '';
  if (required && !s) throw fail(400, `${label}: обязательное поле`);
  if (s.length > max) throw fail(400, `${label}: не длиннее ${max} символов`);
  return s;
};
const fileUrl = value => {
  if (value == null || value === '') return null;
  value=canonicalMediaUrl(value);
  if (typeof value !== 'string' || !/^\/(api\/media\/[a-f0-9]{32}\.[a-z0-9]{2,5}|models\/[\w.\-]+\.glb|videos\/(?:bezel-ring|prong-ring)\.mp4)$/i.test(value)) throw fail(400, 'Недопустимая ссылка на файл');
  return value;
};
const clock = value => {
  const s = typeof value === 'string' ? value.trim() : '';
  if (!s) return '00:00';
  if (!/^\d{1,3}:[0-5]\d$/.test(s)) throw fail(400, `Таймкод «${s}» должен быть в формате ММ:СС (например, 03:20)`);
  return s;
};
const stageIn = (s, i) => ({
  id: text(s?.id, 60) || `stage-${i}`, name: text(s?.name, 150), time: clock(s?.time), endTime: clock(s?.endTime),
  modelUrl: fileUrl(s?.modelUrl) || '', modelName: text(s?.modelName, 200), modelComment: text(s?.modelComment, 1000), cameraSaved: !!s?.cameraSaved
});
const spotIn = (s, i) => ({
  id: text(s?.id, 60) || `spot-${i}`, title: text(s?.title, 150), time: clock(s?.time), description: text(s?.description, 1000), stageId: text(s?.stageId, 60),
  position: Array.isArray(s?.position) && s.position.length === 3 && s.position.every(Number.isFinite) ? s.position : null
});
const questionIn = q => {
  const type = QUESTION_TYPES.includes(q?.type) ? q.type : 'Тест';
  const out = {type, title: text(q?.title, 500), description: text(q?.description, 2000)};
  if (type === 'Тест') {
    out.options = (Array.isArray(q?.options) ? q.options : []).slice(0, 10).map(o => text(o, 300));
    out.correctIndex = Number.isInteger(q?.correctIndex) && q.correctIndex >= 0 && q.correctIndex < out.options.length ? q.correctIndex : null;
  }
  return out;
};
/* ---------- Срок сдачи: настоящая дата ---------- */
const pad = n => String(n).padStart(2, '0');
export const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
// Приводит 'ГГГГ-ММ-ДД' или 'ДД.ММ.ГГГГ' к 'ГГГГ-ММ-ДД'. Несуществующая дата или мусор → ''.
const isoDate = value => {
  const s = typeof value === 'string' ? value.trim() : '';
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s), y, mo, d;
  if (m) [y, mo, d] = [m[1], m[2], m[3]].map(Number);
  else if ((m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(s))) [d, mo, y] = [m[1], m[2], m[3]].map(Number);
  else return '';
  const date = new Date(Date.UTC(y, mo - 1, d));
  const real = date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
  return real && y >= 2000 && y <= 2100 ? `${y}-${pad(mo)}-${pad(d)}` : '';
};
const list = (value, max) => (Array.isArray(value) ? value.slice(0, max) : []);
const asId = value => { const n = Number(value); return Number.isInteger(n) && n > 0 ? n : null; };

/* ---------- Запросы ---------- */
// Урок/задание видны студенту, если открыты хотя бы одной группе, в которой он состоит ($1 = id студента).
const LESSON_VISIBLE = `l.archived_at IS NULL AND EXISTS (SELECT 1 FROM lesson_groups lg JOIN group_members gm ON gm.group_id = lg.group_id WHERE lg.lesson_id = l.id AND gm.student_id = $1)`;
const TASK_VISIBLE = `k.archived_at IS NULL AND EXISTS (SELECT 1 FROM task_groups tg JOIN group_members gm ON gm.group_id = tg.group_id WHERE tg.task_id = k.id AND gm.student_id = $1)`;

const lessonOut = r => ({
  id: r.id, title: r.title, disciplineId: r.discipline_id, discipline: r.discipline_title, description: r.description, duration: r.duration,
  status: LESSON_STATUS[r.status], videoUrl: clientMediaUrl(r.video_url), videoName: r.video_name || '', modelUrl: clientMediaUrl(r.model_url), modelName: r.model_name || '',
  stages: clientStages(r.stages), spots: r.spots, groups: r.group_ids || []
});
const taskOut = r => ({
  id: r.id, title: r.title, disciplineId: r.discipline_id, discipline: r.discipline_title, lesson: r.lesson_id ? String(r.lesson_id) : '',
  deadline: isoDate(r.deadline), status: TASK_STATUS[r.status], questions: r.questions, groups: r.group_ids || []
});
const submissionOut = r => ({
  id: r.id, taskId: r.task_id, taskTitle: r.task_title, discipline: r.discipline_title, studentId: r.student_id, student: r.student_email, group: r.group_names || '',
  answers: r.answers, questions: r.questions, attachmentUrl: r.attachment_url || '', attachmentName: r.attachment_name || '',
  status: SUBMISSION_STATUS[r.status], autoCheck: canAutoGrade(r.questions), quizResult: r.status==='reviewed'?r.quiz_result:null, comment: r.comment, createdAt: r.created_at, updatedAt: r.updated_at
});

async function teacherLessons(teacherId, lessonId = null) {
  const {rows} = await pool.query(
    `SELECT l.*, d.title AS discipline_title,
            COALESCE((SELECT array_agg(lg.group_id)::int[] FROM lesson_groups lg WHERE lg.lesson_id = l.id), '{}'::int[]) AS group_ids
     FROM lessons l JOIN disciplines d ON d.id = l.discipline_id
     WHERE d.teacher_id = $1 AND l.archived_at IS NULL AND ($2::bigint IS NULL OR l.id = $2)
     ORDER BY l.created_at DESC`, [teacherId, lessonId]);
  return rows.map(lessonOut);
}
async function teacherTasks(teacherId, taskId = null) {
  const {rows} = await pool.query(
    `SELECT k.*, d.title AS discipline_title,
            COALESCE((SELECT array_agg(tg.group_id)::int[] FROM task_groups tg WHERE tg.task_id = k.id), '{}'::int[]) AS group_ids
     FROM tasks k JOIN disciplines d ON d.id = k.discipline_id
     WHERE d.teacher_id = $1 AND k.archived_at IS NULL AND ($2::bigint IS NULL OR k.id = $2)
     ORDER BY k.created_at DESC`, [teacherId, taskId]);
  return rows.map(taskOut);
}
async function ownDiscipline(client, teacherId, id) {
  const disciplineId = asId(id);
  const {rows} = disciplineId ? await client.query('SELECT id FROM disciplines WHERE id = $1 AND teacher_id = $2', [disciplineId, teacherId]) : {rows: []};
  if (!rows.length) throw fail(400, 'Выберите дисциплину');
  return disciplineId;
}
async function ownGroups(client, teacherId, ids) {
  const clean = [...new Set(list(ids, 100).map(asId).filter(Boolean))];
  if (!clean.length) return [];
  const {rows} = await client.query('SELECT id FROM study_groups WHERE teacher_id = $1 AND id = ANY($2::bigint[])', [teacherId, clean]);
  return rows.map(r => r.id);
}
// Пересобирает связку «урок/задание — группы».
async function setGroups(client, kind, id, groupIds) {
  const [table, column] = kind === 'lesson' ? ['lesson_groups', 'lesson_id'] : ['task_groups', 'task_id'];
  await client.query(`DELETE FROM ${table} WHERE ${column} = $1`, [id]);
  if (groupIds.length) await client.query(`INSERT INTO ${table}(${column}, group_id) SELECT $1, unnest($2::bigint[])`, [id, groupIds]);
}

/* ---------- Маршруты ---------- */
const routes = [];
const add = (method, pattern, role, handler, json = true) =>
  routes.push({method, role, handler, json, regex: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$')});
const created = body => ({status: 201, body});

/* --- Дисциплины (преподаватель) --- */
add('GET', '/api/disciplines', 'teacher', async ({user}) => {
  const {rows} = await pool.query(
    `SELECT d.id, d.title, d.description,
            (SELECT COUNT(*) FROM lessons l WHERE l.discipline_id = d.id AND l.archived_at IS NULL)::int AS lessons,
            (SELECT COUNT(*) FROM tasks k WHERE k.discipline_id = d.id AND k.archived_at IS NULL)::int AS tasks
     FROM disciplines d WHERE d.teacher_id = $1 ORDER BY d.created_at`, [user.id]);
  return {disciplines: rows};
});
add('POST', '/api/disciplines', 'teacher', async ({user, body}) => {
  const title = text(body.title, 150, {required: true, label: 'Название дисциплины'});
  try {
    const {rows} = await pool.query('INSERT INTO disciplines(teacher_id, title, description) VALUES($1, $2, $3) RETURNING id, title, description', [user.id, title, text(body.description, 2000)]);
    return created({discipline: rows[0]});
  } catch (error) {
    if (error.code === '23505') throw fail(409, 'Дисциплина с таким названием уже есть');
    throw error;
  }
});

/* --- Уроки (преподаватель) --- */
function lessonValues(body) {
  const stages = list(body.stages, 50).map(stageIn);
  const spots = list(body.spots, 100).map(spotIn);
  return {
    title: text(body.title, 200, {required: true, label: 'Название урока'}),
    description: text(body.description, 5000),
    duration: text(body.duration, 20) || '—',
    status: body.status === 'Опубликован' || body.status === 'published' ? 'published' : 'draft',
    videoUrl: fileUrl(body.videoUrl), videoName: text(body.videoName, 200) || null,
    modelUrl: fileUrl(body.modelUrl), modelName: text(body.modelName, 200) || null,
    stages: JSON.stringify(stages), spots: JSON.stringify(spots)
  };
}
async function assertLessonAssets(client,user,v){
 const urls=new Set([v.videoUrl,v.modelUrl,...JSON.parse(v.stages).map(s=>s.modelUrl)].filter(Boolean));
 for(const url of urls)if(!await canAttachLessonMedia(client,user,url))throw fail(403,'Этот учебный файл вам недоступен. Загрузите собственный файл.');
}
add('GET', '/api/lessons', 'teacher', async ({user}) => ({lessons: await teacherLessons(user.id)}));
add('POST', '/api/lessons', 'teacher', async ({user, body}) => {
  const v = lessonValues(body);
  const id = await tx(async client => {
    const disciplineId = await ownDiscipline(client, user.id, body.disciplineId);
    await assertLessonAssets(client,user,v);
    const {rows} = await client.query(
      `INSERT INTO lessons(discipline_id, title, description, duration, status, video_url, video_name, model_url, model_name, stages, spots)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11::jsonb) RETURNING id`,
      [disciplineId, v.title, v.description, v.duration, v.status, v.videoUrl, v.videoName, v.modelUrl, v.modelName, v.stages, v.spots]);
    await setGroups(client, 'lesson', rows[0].id, await ownGroups(client, user.id, body.groups));
    return rows[0].id;
  });
  return created({lesson: (await teacherLessons(user.id, id))[0]});
});
add('PUT', '/api/lessons/:id', 'teacher', async ({user, body, params}) => {
  const id = asId(params.id);
  const v = lessonValues(body);
  await tx(async client => {
    const own = await client.query('SELECT l.id FROM lessons l JOIN disciplines d ON d.id = l.discipline_id WHERE l.id = $1 AND d.teacher_id = $2 AND l.archived_at IS NULL FOR UPDATE OF l', [id, user.id]);
    if (!own.rows.length) throw fail(404, 'Урок не найден');
    const disciplineId = await ownDiscipline(client, user.id, body.disciplineId);
    await assertLessonAssets(client,user,v);
    await client.query(
      `UPDATE lessons SET discipline_id=$2, title=$3, description=$4, duration=$5, status=$6, video_url=$7, video_name=$8, model_url=$9, model_name=$10,
              stages=$11::jsonb, spots=$12::jsonb, updated_at=NOW() WHERE id=$1`,
      [id, disciplineId, v.title, v.description, v.duration, v.status, v.videoUrl, v.videoName, v.modelUrl, v.modelName, v.stages, v.spots]);
    await setGroups(client, 'lesson', id, await ownGroups(client, user.id, body.groups));
  });
  return {lesson: (await teacherLessons(user.id, id))[0]};
});
add('DELETE', '/api/lessons/:id', 'teacher', async ({user, params}) => {
  const archived = await tx(client=>archiveLesson(client,user.id,asId(params.id)));
  if (!archived) throw fail(404, 'Урок не найден');
  return {ok: true};
}, false);

/* --- Задания (преподаватель) --- */
async function taskValues(client, user, body, previousDeadline = '') {
  const disciplineId = await ownDiscipline(client, user.id, body.disciplineId);
  let lessonId = asId(body.lesson ?? body.lessonId);
  if (lessonId) {
    const {rows} = await client.query('SELECT l.id FROM lessons l JOIN disciplines d ON d.id = l.discipline_id WHERE l.id = $1 AND d.teacher_id = $2 AND l.archived_at IS NULL FOR SHARE OF l', [lessonId, user.id]);
    if (!rows.length) throw fail(404, 'Выбранный урок недоступен или удалён');
  }
  const status = body.status === 'Активно' || body.status === 'active' ? 'active' : 'draft';
  const questions = list(body.questions, 50).map(questionIn);
  if (status === 'active' && !questions.some(q => q.title)) throw fail(400, 'Добавьте хотя бы один вопрос с формулировкой');
  if(status==='active'&&questions.length&&questions.every(q=>q.type==='Тест')&&!canAutoGrade(questions))throw fail(400,'Для теста укажите корректные варианты и один правильный ответ в каждом вопросе.');
  const rawDeadline = typeof body.deadline === 'string' ? body.deadline.trim() : '';
  const deadline = isoDate(rawDeadline);
  if (rawDeadline && !deadline) throw fail(400, 'Срок сдачи указан неверно. Выберите существующую дату в календаре.');
  if (status === 'active' && !deadline) throw fail(400, 'Укажите срок сдачи, чтобы выдать задание.');
  // Новую дату в прошлом ставить нельзя (уже сохранённую старую дату оставить можно).
  if (deadline && deadline < todayISO() && deadline !== isoDate(previousDeadline)) throw fail(400, 'Срок сдачи не может быть в прошлом.');
  return {
    disciplineId, lessonId, status, questions: JSON.stringify(questions),
    title: text(body.title, 200, {required: true, label: 'Название задания'}), deadline: deadline || null
  };
}
add('GET', '/api/tasks', 'teacher', async ({user}) => ({tasks: await teacherTasks(user.id)}));
add('POST', '/api/tasks', 'teacher', async ({user, body}) => {
  const id = await tx(async client => {
    const v = await taskValues(client, user, body);
    const {rows} = await client.query(
      'INSERT INTO tasks(discipline_id, lesson_id, title, deadline, status, questions) VALUES($1,$2,$3,$4,$5,$6::jsonb) RETURNING id',
      [v.disciplineId, v.lessonId, v.title, v.deadline, v.status, v.questions]);
    await setGroups(client, 'task', rows[0].id, await ownGroups(client, user.id, body.groups));
    return rows[0].id;
  });
  return created({task: (await teacherTasks(user.id, id))[0]});
});
add('PUT', '/api/tasks/:id', 'teacher', async ({user, body, params}) => {
  const id = asId(params.id);
  await tx(async client => {
    const own = await client.query('SELECT k.id, k.deadline, k.questions FROM tasks k JOIN disciplines d ON d.id = k.discipline_id WHERE k.id = $1 AND d.teacher_id = $2 AND k.archived_at IS NULL FOR UPDATE OF k', [id, user.id]);
    if (!own.rows.length) throw fail(404, 'Задание не найдено');
    const v = await taskValues(client, user, body, own.rows[0].deadline);
    if (canAutoGrade(own.rows[0].questions) || canAutoGrade(JSON.parse(v.questions))) {
      const check = await client.query('SELECT k.questions <> $2::jsonb AND EXISTS (SELECT 1 FROM submissions s WHERE s.task_id=k.id) AS protected FROM tasks k WHERE k.id=$1', [id,v.questions]);
      if (check.rows[0]?.protected) throw fail(409, 'У теста уже есть ответы. Создайте новый тест, чтобы изменить вопросы или ключи.');
    }
    await client.query(
      'UPDATE tasks SET discipline_id=$2, lesson_id=$3, title=$4, deadline=$5, status=$6, questions=$7::jsonb, updated_at=NOW() WHERE id=$1',
      [id, v.disciplineId, v.lessonId, v.title, v.deadline, v.status, v.questions]);
    await setGroups(client, 'task', id, await ownGroups(client, user.id, body.groups));
  });
  return {task: (await teacherTasks(user.id, id))[0]};
});
add('DELETE', '/api/tasks/:id', 'teacher', async ({user, params}) => {
  const archived = await tx(client=>archiveTask(client,user.id,asId(params.id)));
  if (!archived) throw fail(404, 'Задание не найдено');
  return {ok: true};
}, false);

/* --- Работы студентов: список и проверка (преподаватель) --- */
add('GET', '/api/submissions', 'teacher', async ({user}) => {
  const {rows} = await pool.query(
    `SELECT s.*, u.email AS student_email, k.title AS task_title, k.questions, d.title AS discipline_title,
            COALESCE((SELECT string_agg(g.name, ', ' ORDER BY g.name) FROM group_members gm JOIN study_groups g ON g.id = gm.group_id
                      WHERE gm.student_id = u.id AND g.teacher_id = $1), '') AS group_names
     FROM submissions s JOIN tasks k ON k.id = s.task_id JOIN disciplines d ON d.id = k.discipline_id JOIN users u ON u.id = s.student_id
     WHERE d.teacher_id = $1 AND k.archived_at IS NULL ORDER BY s.updated_at DESC`, [user.id]);
  return {submissions: rows.map(submissionOut)};
});
// Только преподаватель-владелец задания запускает автопроверку сохранённых ответов.
add('POST', '/api/submissions/:id/auto-check', 'teacher', async ({user, params}) => {
  return tx(async client => {
    const {rows} = await client.query(`SELECT s.id,s.answers,s.status,s.quiz_result,k.questions
      FROM submissions s JOIN tasks k ON k.id=s.task_id JOIN disciplines d ON d.id=k.discipline_id
      WHERE s.id=$1 AND d.teacher_id=$2 AND k.archived_at IS NULL FOR UPDATE OF s FOR SHARE OF k`, [asId(params.id),user.id]);
    const work=rows[0];
    if (!work) throw fail(404, 'Работа не найдена');
    if (!canAutoGrade(work.questions)) throw fail(400, 'Это задание требует ручной проверки');
    if (work.status==='revision') throw fail(409, 'Дождитесь повторной сдачи работы');
    if (work.status==='reviewed' && work.quiz_result) return {ok:true,quizResult:work.quiz_result};
    let result;
    try { result=gradeQuiz(work.questions,work.answers); }
    catch (error) { if (error instanceof RangeError) throw fail(400,error.message); throw error; }
    await client.query(`UPDATE submissions SET status='reviewed',grade=NULL,quiz_result=$2::jsonb,reviewed_at=NOW(),updated_at=NOW() WHERE id=$1`,[work.id,JSON.stringify(result)]);
    return {ok:true,quizResult:result};
  });
});
add('PUT', '/api/submissions/:id/review', 'teacher', async ({user, body, params}) => {
  const status = ['reviewed', 'Проверено'].includes(body.status) ? 'reviewed' : ['revision', 'На доработку'].includes(body.status) ? 'revision' : null;
  if (!status) throw fail(400, 'Выберите результат проверки');
  const comment = text(body.comment, 2000);
  if (status === 'revision' && !comment) throw fail(400, 'Напишите комментарий: что нужно доработать');
  await tx(async client => {
    const {rows} = await client.query(`SELECT s.id,k.questions FROM submissions s JOIN tasks k ON k.id=s.task_id JOIN disciplines d ON d.id=k.discipline_id WHERE s.id=$1 AND d.teacher_id=$2 AND k.archived_at IS NULL FOR UPDATE OF s FOR SHARE OF k`,[asId(params.id),user.id]);
    if (!rows.length) throw fail(404,'Работа не найдена');
    if (status==='reviewed' && canAutoGrade(rows[0].questions)) throw fail(400,'Для теста используйте автопроверку без оценки');
    await client.query(`UPDATE submissions SET status=$2,grade=$3,comment=$4,quiz_result=NULL,reviewed_at=NOW(),updated_at=NOW() WHERE id=$1`,[rows[0].id,status,null,comment]);
  });
  return {ok: true};
});

/* --- Ученики преподавателя и их прогресс --- */
add('GET', '/api/students', 'teacher', async ({user}) => {
  const [members, lessons, works] = await Promise.all([
    pool.query(
      `SELECT u.id, u.email, gm.joined_at, g.id AS group_id, g.name AS group_name
       FROM group_members gm JOIN users u ON u.id = gm.student_id JOIN study_groups g ON g.id = gm.group_id
       WHERE g.teacher_id = $1 ORDER BY gm.joined_at`, [user.id]),
    pool.query(
      `SELECT p.student_id, COUNT(*) FILTER (WHERE p.completed)::int AS lessons_done
       FROM lesson_progress p JOIN lessons l ON l.id = p.lesson_id JOIN disciplines d ON d.id = l.discipline_id
       WHERE d.teacher_id = $1 AND l.archived_at IS NULL GROUP BY p.student_id`, [user.id]),
    pool.query(
      `SELECT s.student_id, COUNT(*)::int AS submitted, COUNT(*) FILTER (WHERE s.status = 'reviewed')::int AS reviewed,
              COALESCE(SUM((s.quiz_result->>'correct')::int) FILTER (WHERE s.status = 'reviewed'),0)::int AS quiz_correct, COALESCE(SUM((s.quiz_result->>'total')::int) FILTER (WHERE s.status = 'reviewed'),0)::int AS quiz_total
       FROM submissions s JOIN tasks k ON k.id = s.task_id JOIN disciplines d ON d.id = k.discipline_id
       WHERE d.teacher_id = $1 AND k.archived_at IS NULL GROUP BY s.student_id`, [user.id])
  ]);
  const done = new Map(lessons.rows.map(r => [r.student_id, r.lessons_done]));
  const subs = new Map(works.rows.map(r => [r.student_id, r]));
  const students = new Map();
  for (const m of members.rows) {
    if (!students.has(m.id)) {
      const w = subs.get(m.id);
      students.set(m.id, {
        id: m.id, email: m.email, joinedAt: m.joined_at, groupIds: [], groups: [], lessonsDone: done.get(m.id) || 0,
        submitted: w?.submitted || 0, reviewed: w?.reviewed || 0, quizCorrect: w?.quiz_correct || 0, quizTotal: w?.quiz_total || 0
      });
    }
    const s = students.get(m.id);
    s.groupIds.push(m.group_id); s.groups.push(m.group_name);
  }
  return {students: [...students.values()]};
});

/* --- Кабинет студента: всё, что доступно через его группы --- */
add('GET', '/api/student/overview', 'student', async ({user}) => {
  const [groups, lessons, tasks] = await Promise.all([
    pool.query(`SELECT g.id, g.name, u.email AS teacher_email FROM study_groups g JOIN group_members m ON m.group_id = g.id JOIN users u ON u.id = g.teacher_id WHERE m.student_id = $1 ORDER BY m.joined_at`, [user.id]),
    pool.query(
      `SELECT l.*, d.title AS discipline_title, COALESCE(NULLIF(trim(concat_ws(' ',t.first_name,t.last_name)),''),t.email) AS teacher_email,
              COALESCE(p.percent, 0) AS percent, COALESCE(p.completed, FALSE) AS completed,
              (SELECT COUNT(*) FROM tasks k WHERE k.lesson_id = l.id AND k.status = 'active' AND ${TASK_VISIBLE})::int AS task_count
       FROM lessons l JOIN disciplines d ON d.id = l.discipline_id JOIN users t ON t.id = d.teacher_id
       LEFT JOIN lesson_progress p ON p.lesson_id = l.id AND p.student_id = $1
       WHERE l.status = 'published' AND ${LESSON_VISIBLE}
       ORDER BY d.title, l.created_at`, [user.id]),
    pool.query(
      `SELECT k.*, d.title AS discipline_title, COALESCE(NULLIF(trim(concat_ws(' ',t.first_name,t.last_name)),''),t.email) AS teacher_email,
              s.id AS submission_id, s.status AS submission_status, s.grade, s.comment, s.quiz_result, s.answers, s.attachment_name, s.attachment_url, s.updated_at AS submitted_at
       FROM tasks k JOIN disciplines d ON d.id = k.discipline_id JOIN users t ON t.id = d.teacher_id
       LEFT JOIN submissions s ON s.task_id = k.id AND s.student_id = $1
       WHERE k.status = 'active' AND ${TASK_VISIBLE}
       ORDER BY k.created_at`, [user.id])
  ]);

  const disciplines = new Map();
  const bucket = (id, title, teacher) => {
    if (!disciplines.has(id)) disciplines.set(id, {id, title, teacher, lessons: 0, lessonsDone: 0, assignments: 0, tasksDone: 0, progress: 0});
    return disciplines.get(id);
  };
  const lessonList = lessons.rows.map(r => {
    const d = bucket(r.discipline_id, r.discipline_title, r.teacher_email);
    d.lessons++; if (r.completed) d.lessonsDone++;
    return {
      id: r.id, discipline: r.discipline_id, title: r.title, description: r.description, duration: r.duration, teacher: r.teacher_email,
      videoUrl: clientMediaUrl(r.video_url), modelUrl: clientMediaUrl(r.model_url), stages: clientStages(r.stages), spots: r.spots,
      progress: r.completed ? 100 : r.percent, completed: r.completed, tasks: r.task_count
    };
  });
  const taskList = tasks.rows.map(r => {
    const d = bucket(r.discipline_id, r.discipline_title, r.teacher_email);
    d.assignments++; if (r.submission_status) d.tasksDone++;
    return {
      id: r.id, discipline: r.discipline_id, title: r.title, deadline: isoDate(r.deadline), overdue: !!isoDate(r.deadline) && isoDate(r.deadline) < todayISO(), lesson: r.lesson_id,
      autoCheck: canAutoGrade(r.questions),
      questions: r.questions.map(({correctIndex, ...question}) => question), // правильные ответы студенту не отправляем
      submission: r.submission_status ? {
        id: r.submission_id, status: SUBMISSION_STATUS[r.submission_status], comment: r.comment, quizResult: r.submission_status==='reviewed'?r.quiz_result:null, answers: r.answers,
        attachmentName: r.attachment_name || '', attachmentUrl: r.attachment_url || '', updatedAt: r.submitted_at
      } : null
    };
  });
  for (const d of disciplines.values()) {
    const total = d.lessons + d.assignments;
    d.progress = total ? Math.round(100 * (d.lessonsDone + d.tasksDone) / total) : 0;
  }
  const quizzes = taskList.map(t=>t.submission?.quizResult).filter(Boolean);
  return {
    groups: groups.rows, disciplines: [...disciplines.values()], lessons: lessonList, tasks: taskList,
    stats: {
      lessonsTotal: lessonList.length, lessonsDone: lessonList.filter(l => l.completed).length,
      tasksTotal: taskList.length, tasksDone: taskList.filter(t => t.submission).length,
      quizCorrect: quizzes.reduce((a,q)=>a+q.correct,0), quizTotal: quizzes.reduce((a,q)=>a+q.total,0)
    }
  };
});

// Прогресс по уроку: процент просмотра и отметка «пройден».
add('PUT', '/api/lessons/:id/progress', 'student', async ({user, body, params}) => {
  const lessonId = asId(params.id);
  const visible = await pool.query(`SELECT 1 FROM lessons l WHERE l.id = $2 AND l.status = 'published' AND ${LESSON_VISIBLE}`, [user.id, lessonId]);
  if (!visible.rowCount) throw fail(404, 'Урок не найден');
  const completed = body.completed === true;
  const percent = completed ? 100 : Math.max(0, Math.min(100, Math.round(Number(body.percent) || 0)));
  await pool.query(
    `INSERT INTO lesson_progress(lesson_id, student_id, percent, completed, completed_at)
     VALUES($1, $2, $3::smallint, $4::boolean, CASE WHEN $4::boolean THEN NOW() END)
     ON CONFLICT (lesson_id, student_id) DO UPDATE SET
       percent = GREATEST(lesson_progress.percent, EXCLUDED.percent),
       completed = lesson_progress.completed OR EXCLUDED.completed,
       completed_at = COALESCE(lesson_progress.completed_at, EXCLUDED.completed_at),
       updated_at = NOW()`, [lessonId, user.id, percent, completed]);
  return {ok: true};
});

// Отправка работы. После статуса «На доработку» работу можно отправить повторно.
add('POST', '/api/tasks/:id/submit', 'student', async ({user, body, params}) => {
  const taskId = asId(params.id);
  const result = await tx(async client => {
    const visible = await client.query(`SELECT k.questions FROM tasks k WHERE k.id = $2 AND k.status = 'active' AND ${TASK_VISIBLE} FOR SHARE OF k`, [user.id, taskId]);
    if (!visible.rowCount) throw fail(404, 'Задание не найдено или не выдано вашей группе');
    const raw = body.answers && typeof body.answers === 'object' && !Array.isArray(body.answers) ? body.answers : {};
    const answers = {};
    for (const [key, value] of Object.entries(raw).slice(0, 50)) {
      if (!/^(0|[1-9]\d*)$/.test(key)) continue;
      answers[key] = Number.isInteger(value) ? value : text(String(value ?? ''), 5000);
    }
    let isQuiz;
    try { isQuiz = validateQuizAnswers(visible.rows[0].questions, answers); }
    catch (error) { if (error instanceof RangeError) throw fail(400, error.message); throw error; }
    if (!isQuiz && !Object.values(answers).some(v => Number.isInteger(v) || String(v).trim())) throw fail(400, 'Заполните хотя бы один ответ');
    const attachment=fileUrl(body.attachmentUrl);
    if(!await canAttachSubmissionMedia(client,user,attachment))throw fail(403,'Этот файл вам недоступен. Загрузите собственный файл.');
    const {rowCount} = await client.query(
      `INSERT INTO submissions(task_id, student_id, answers, attachment_url, attachment_name, status)
       VALUES($1, $2, $3::jsonb, $4, $5, 'pending')
       ON CONFLICT (task_id, student_id) DO UPDATE SET
         answers = EXCLUDED.answers, attachment_url = EXCLUDED.attachment_url, attachment_name = EXCLUDED.attachment_name,
         status = 'pending', grade = NULL, comment = '', quiz_result = NULL, reviewed_at = NULL, updated_at = NOW()
       WHERE submissions.status = 'revision'`,
      [taskId, user.id, JSON.stringify(answers), attachment, text(body.attachmentName, 200) || null]);
    if (!rowCount) throw fail(409, 'Работа уже отправлена. Повторная отправка возможна, только если преподаватель вернул её на доработку.');
    return {ok:true};
  });
  return created(result);
});

/* ---------- Диспетчер ---------- */
export async function content(req, res) {
  const route = routePath(req);
  if (!route.startsWith('/api/')) return false;
  let found = null, params = {};
  for (const r of routes) {
    if (r.method !== req.method) continue;
    const m = r.regex.exec(route);
    if (m) { found = r; params = m.groups || {}; break; }
  }
  if (!found) return false;
  try {
    const user = await currentUser(req);
    if (!user) throw fail(401, 'Войдите в аккаунт');
    if (found.role !== user.role) throw fail(403, 'Недостаточно прав');
    if (req.method !== 'GET' && !originOK(req)) throw fail(403, 'Недопустимый источник запроса');
    const body = found.json && req.method !== 'GET' ? await readJSON(req) : {};
    const result = await found.handler({user, body, params});
    if (result && result.status && result.body) send(res, result.status, result.body);
    else send(res, 200, result);
  } catch (error) {
    sendError(res, error, 'API');
  }
  return true;
}
