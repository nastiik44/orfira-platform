// Обновление второго урока той же дисциплины. Урок 1 и работы студентов не изменяются.
import {pool,tx,initDatabase,closeDatabase,explainDbError} from './db.mjs';
import {ROOT} from './env.mjs';
import {access,mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {createInterface} from 'node:readline/promises';
import {lesson2 as v} from './lesson2-data.mjs';
import {lesson2Tasks} from './lesson2-tasks.mjs';
import {LESSON1_ALIASES,LESSON2_ALIASES} from './lesson-titles.mjs';
const rl=createInterface({input:process.stdin,output:process.stdout});
const pick=async(rows,label,preferred=[])=>{
 const hint=preferred.length===1?String(preferred[0].id):rows.length===1?String(rows[0].id):'';
 console.table(rows);
 const id=(await rl.question(`${label}: ID${hint?' (Enter = '+hint+')':''}: `)).trim()||hint;
 const row=rows.find(r=>String(r.id)===id);if(!row)throw Error('Неверный ID. Изменения не внесены.');return row;
};
const deadline=()=>{const d=new Date();d.setDate(d.getDate()+14);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};
try{
 for(const asset of [v.videoUrl,v.modelUrl,'/videos/prong-ring-poster.jpg'])await access(path.join(ROOT,'server','lesson-media',asset));
 await initDatabase();
 const teachers=(await pool.query("SELECT id,email FROM users WHERE role='teacher' ORDER BY id")).rows;
 if(!teachers.length)throw Error('Сначала создайте преподавателя и первый урок.');
 const email=process.argv[2]?.trim().toLowerCase();
 const teacher=email?teachers.find(t=>t.email.toLowerCase()===email):teachers.length===1?teachers[0]:await pick(teachers,'Преподаватель');
 if(!teacher)throw Error('Преподаватель с указанной почтой не найден.');
 console.log('Преподаватель:',teacher.email);
 const lessons=(await pool.query('SELECT l.id,l.title,l.discipline_id,l.status,d.title AS discipline FROM lessons l JOIN disciplines d ON d.id=l.discipline_id WHERE d.teacher_id=$1 AND l.archived_at IS NULL ORDER BY l.id',[teacher.id])).rows;
 const firstCandidates=lessons.filter(l=>!LESSON2_ALIASES.includes(l.title));
 if(!firstCandidates.length)throw Error('Сначала добавьте первый урок: npm run seed:content');
 const first=await pick(firstCandidates,'Первый урок (определяет дисциплину и группы)',firstCandidates.filter(l=>LESSON1_ALIASES.includes(l.title)));
 const remaining=lessons.filter(l=>l.discipline_id===first.discipline_id&&l.id!==first.id);
 const exact=remaining.filter(l=>LESSON2_ALIASES.includes(l.title));
 let second=null;
 if(remaining.length){console.table(remaining);const hint=exact.length===1?String(exact[0].id):'';const id=(await rl.question(`ID второго урока${hint?' (Enter = '+hint+')':''}, либо 0 для создания: `)).trim()||hint;if(id!=='0'){second=remaining.find(l=>String(l.id)===id);if(!second)throw Error('Неверный ID второго урока.');}else if(exact.length)throw Error('Второй урок уже существует. Выберите его ID.');}
 console.log(`${second?'Обновить «'+second.title+'»':'Создать второй урок'} в дисциплине «${first.discipline}». Если групп нет, урок останется черновиком. Добавить тест и практическую работу, не изменяя существующие задания.`);
 if((await rl.question('Для подтверждения введите ДА: ')).trim().toUpperCase()!=='ДА'){console.log('Отменено.');}else{
 const result=await tx(async db=>{
  const locked=(await db.query('SELECT l.id,l.discipline_id FROM lessons l JOIN disciplines d ON d.id=l.discipline_id WHERE l.id=$1 AND d.teacher_id=$2 AND l.archived_at IS NULL FOR UPDATE OF l',[first.id,teacher.id])).rows[0];if(!locked||locked.discipline_id!==first.discipline_id)throw Error('Первый урок изменился. Повторите команду.');
  const firstGroups=(await db.query('SELECT group_id FROM lesson_groups WHERE lesson_id=$1',[first.id])).rows.map(r=>r.group_id);
  let id,groups=firstGroups,old=null;
  if(second){old=(await db.query('SELECT * FROM lessons WHERE id=$1 AND discipline_id=$2 AND archived_at IS NULL FOR UPDATE',[second.id,first.discipline_id])).rows[0];if(!old||old.title!==second.title)throw Error('Второй урок изменился. Повторите команду.');id=old.id;const oldGroups=(await db.query('SELECT group_id FROM lesson_groups WHERE lesson_id=$1',[id])).rows.map(r=>r.group_id);if(oldGroups.length)groups=oldGroups;
   const tasks=(await db.query('SELECT * FROM tasks WHERE lesson_id=$1',[id])).rows;await mkdir(path.join(ROOT,'server','data'),{recursive:true});const backup=path.join(ROOT,'server','data',`lesson2-backup-${id}-${Date.now()}.json`);await writeFile(backup,JSON.stringify({lesson:old,tasks,groupIds:oldGroups},null,2),{flag:'wx',mode:0o600});console.log('Резервная копия:',backup);
   await db.query('UPDATE lessons SET title=$2,description=$3,duration=$4,video_url=$5,video_name=$6,model_url=$7,model_name=$8,stages=$9::jsonb,spots=$10::jsonb,status=$11,updated_at=NOW() WHERE id=$1',[id,v.title,v.description,v.duration,v.videoUrl,v.videoName,v.modelUrl,v.modelName,JSON.stringify(v.stages),JSON.stringify(v.spots),groups.length?'published':'draft']);
  }else{
   const duplicate=(await db.query('SELECT id FROM lessons WHERE discipline_id=$1 AND archived_at IS NULL AND title=ANY($2::text[])',[first.discipline_id,LESSON2_ALIASES])).rows[0];if(duplicate)throw Error('Второй урок уже существует.');
   id=(await db.query('INSERT INTO lessons(discipline_id,title,description,duration,video_url,video_name,model_url,model_name,stages,spots,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10::jsonb,$11) RETURNING id',[first.discipline_id,v.title,v.description,v.duration,v.videoUrl,v.videoName,v.modelUrl,v.modelName,JSON.stringify(v.stages),JSON.stringify(v.spots),groups.length?'published':'draft'])).rows[0].id;
  }
  for(const g of groups)await db.query('INSERT INTO lesson_groups(lesson_id,group_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[id,g]);
  let added=0;for(const t of lesson2Tasks){const exists=(await db.query('SELECT id FROM tasks WHERE lesson_id=$1 AND title=$2',[id,t.title])).rows[0];if(exists)continue;const task=(await db.query('INSERT INTO tasks(discipline_id,lesson_id,title,deadline,status,questions) VALUES($1,$2,$3,$4,$5,$6::jsonb) RETURNING id',[first.discipline_id,id,t.title,deadline(),groups.length?'active':'draft',JSON.stringify(t.questions)])).rows[0];for(const g of groups)await db.query('INSERT INTO task_groups(task_id,group_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[task.id,g]);added++;}
  return {id,groups:groups.length,added};
 });console.log(`Урок ${result.id}: 11 этапов, 11 хотспотов, групп: ${result.groups}, новых заданий: ${result.added}. ${result.groups?'Урок опубликован.':'Назначьте учебные группы и опубликуйте урок в кабинете.'}`);
 }
}catch(e){console.error('Ошибка:',e.code?explainDbError(e):e.message);process.exitCode=1;}finally{rl.close();await closeDatabase();}
