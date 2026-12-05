import {randomBytes} from 'node:crypto';
import {pool} from './db.mjs';
import {fail, send, sendError, routePath, currentUser, originOK, readJSON} from './http.mjs';

const newCode = () => randomBytes(6).toString('hex').toUpperCase(); // 12 символов A-F, 0-9

export async function groups(req, res) {
  const route = routePath(req);
  if (!route.startsWith('/api/groups')) return false;
  try {
    const user = await currentUser(req);
    if (!user) throw fail(401, 'Войдите в аккаунт');

    // Список групп: преподавателю — свои (с кодом и числом участников), студенту — те, куда он вступил.
    if (req.method === 'GET' && route === '/api/groups') {
      const {rows} = user.role === 'teacher'
        ? await pool.query(
            `SELECT g.id, g.name, g.invite_code, g.created_at, COUNT(m.student_id)::int AS member_count
             FROM study_groups g LEFT JOIN group_members m ON m.group_id = g.id
             WHERE g.teacher_id = $1 GROUP BY g.id ORDER BY g.created_at DESC`, [user.id])
        : await pool.query(
            `SELECT g.id, g.name, u.email AS teacher_email, g.created_at
             FROM study_groups g JOIN group_members m ON m.group_id = g.id JOIN users u ON u.id = g.teacher_id
             WHERE m.student_id = $1 ORDER BY m.joined_at DESC`, [user.id]);
      send(res, 200, {groups: rows});
      return true;
    }

    if (req.method === 'GET' && /^\/api\/groups\/\d+\/members$/.test(route)) {
      if (user.role !== 'teacher') throw fail(403, 'Недостаточно прав');
      const id = route.split('/')[3];
      const {rows} = await pool.query(
        `SELECT u.id, u.email, m.joined_at FROM group_members m
         JOIN users u ON u.id = m.student_id JOIN study_groups g ON g.id = m.group_id
         WHERE g.id = $1 AND g.teacher_id = $2 ORDER BY m.joined_at DESC`, [id, user.id]);
      send(res, 200, {members: rows});
      return true;
    }

    if (req.method !== 'POST') throw fail(405, 'Метод не поддерживается');
    if (!originOK(req)) throw fail(403, 'Недопустимый источник запроса');
    const data = await readJSON(req, 4096);

    if (route === '/api/groups') {
      if (user.role !== 'teacher') throw fail(403, 'Только преподаватель может создавать группы');
      const name = typeof data.name === 'string' ? data.name.trim() : '';
      if (name.length < 2 || name.length > 100) throw fail(400, 'Название группы: от 2 до 100 символов');
      let result;
      for (let i = 0; i < 4 && !result; i++) { // на случай (очень редкого) совпадения кода
        try {
          result = await pool.query('INSERT INTO study_groups(name, teacher_id, invite_code) VALUES($1, $2, $3) RETURNING id, name, invite_code, created_at', [name, user.id, newCode()]);
        } catch (error) { if (error.code !== '23505') throw error; }
      }
      if (!result) throw fail(503, 'Не удалось создать код приглашения');
      send(res, 201, {group: result.rows[0]});
      return true;
    }

    if (route === '/api/groups/join') {
      if (user.role !== 'student') throw fail(403, 'Записываться в группы могут только студенты');
      const invite = typeof data.code === 'string' ? data.code.trim().toUpperCase() : '';
      if (!/^[A-F0-9]{12}$/.test(invite)) throw fail(400, 'Неверный формат кода: 12 символов (цифры и буквы A–F)');
      const {rows} = await pool.query('SELECT id, name FROM study_groups WHERE invite_code = $1', [invite]);
      if (!rows.length) throw fail(404, 'Группа с таким кодом не найдена');
      const group = rows[0];
      const result = await pool.query('INSERT INTO group_members(group_id, student_id) VALUES($1, $2) ON CONFLICT DO NOTHING RETURNING group_id', [group.id, user.id]);
      if (!result.rowCount) throw fail(409, 'Вы уже состоите в этой группе');
      send(res, 201, {group});
      return true;
    }
    throw fail(404, 'Не найдено');
  } catch (error) {
    sendError(res, error, 'Groups');
  }
  return true;
}
