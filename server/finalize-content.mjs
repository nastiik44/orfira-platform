// Safe targeted update: preserve lesson IDs, student work, and archived tests.
import {pool,tx,initDatabase,closeDatabase,explainDbError} from './db.mjs';
import {ROOT} from './env.mjs';
import {LESSON1_TITLE} from './lesson-titles.mjs';
import {isFirstLesson,planTasks} from './finalize-plan.mjs';
import {createInterface} from 'node:readline/promises';
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
const rl=createInterface({input:process.stdin,output:process.stdout});
async function pick(rows,label){
 if(!rows.length)throw Error(`${label}: подходящих записей нет. Изменения не внесены.`);
 if(rows.length===1)return rows[0];
 console.table(rows.map(({id,title,email,discipline})=>({id,title,email,discipline})));
 const id=(await rl.question(`${label}, ID: `)).trim();
 const selected=rows.find(x=>String(x.id)===id);if(!selected)throw Error('Неверный ID.');
 return selected;
}
try{
 await initDatabase();
 const teachers=(await pool.query("SELECT id,email FROM users WHERE role='teacher' ORDER BY id")).rows;
 const email=process.argv[2]?.trim().toLowerCase();
 const teacher=email?teachers.find(t=>t.email.toLowerCase()===email):await pick(teachers,'Преподаватель');
 if(!teacher)throw Error('Преподаватель с указанной почтой не найден.');
 console.log('Преподаватель:',teacher.email);
 const lessons=(await pool.query('SELECT l.id,l.title,l.discipline_id,d.title AS discipline FROM lessons l JOIN disciplines d ON d.id=l.discipline_id WHERE d.teacher_id=$1 AND l.archived_at IS NULL ORDER BY l.id',[teacher.id])).rows;
 const candidates=lessons.filter(isFirstLesson);
 const first=candidates.length?await pick(candidates,'Урок с глухим кастом'):null;
 if(!first)console.log('Урок с глухим кастом не найден; проверяем только задания.');
 const tasks=(await pool.query(`SELECT k.*,l.title AS lesson_title,(SELECT COUNT(*) FROM submissions s WHERE s.task_id=k.id)::int AS works
  FROM tasks k JOIN disciplines d ON d.id=k.discipline_id LEFT JOIN lessons l ON l.id=k.lesson_id
  WHERE d.teacher_id=$1 AND k.archived_at IS NULL ORDER BY k.id`,[teacher.id])).rows;
 const plans=planTasks(tasks,first?.id);
 if(first)console.log('Урок:',first.id,first.title,'→',LESSON1_TITLE);
 console.table(plans.map(p=>({id:p.task.id,задание:p.task.title,урок:p.task.lesson_title,работ:p.task.works,действие:p.action==='archive'?'Скрыть (работы сохраняются)':'Исправить название'})));
 if(!plans.length&&(!first||first.title===LESSON1_TITLE))console.log('Изменения не требуются.');
 else if((await rl.question('Применить перечисленные изменения? Введите ДА: ')).trim().toUpperCase()==='ДА'){
  await tx(async db=>{
   const current=first?(await db.query('SELECT l.* FROM lessons l JOIN disciplines d ON d.id=l.discipline_id WHERE l.id=$1 AND d.teacher_id=$2 AND l.archived_at IS NULL FOR UPDATE OF l',[first.id,teacher.id])).rows[0]:null;
   if(first&&(!current||current.title!==first.title))throw Error('Урок изменился, запустите команду повторно.');
   const selected=[];
   for(const p of plans){
    const t=(await db.query('SELECT k.* FROM tasks k JOIN disciplines d ON d.id=k.discipline_id WHERE k.id=$1 AND d.teacher_id=$2 AND k.archived_at IS NULL FOR UPDATE OF k',[p.task.id,teacher.id])).rows[0];
    if(!t||t.title!==p.task.title||String(t.lesson_id)!==String(p.task.lesson_id)||JSON.stringify(t.questions)!==JSON.stringify(p.task.questions))throw Error('Задание изменилось, запустите команду повторно.');
    selected.push(t);
   }
   if(current&&current.title!==LESSON1_TITLE){
    const dup=await db.query('SELECT 1 FROM lessons WHERE discipline_id=$1 AND archived_at IS NULL AND title=$2 AND id<>$3',[current.discipline_id,LESSON1_TITLE,current.id]);
    if(dup.rowCount)throw Error('В этой дисциплине уже есть урок с целевым названием. Проверьте записи вручную.');
   }
   await mkdir(path.join(ROOT,'server','data'),{recursive:true});
   const backup=path.join(ROOT,'server','data',`finalize-content-${Date.now()}.json`);
   await writeFile(backup,JSON.stringify({lesson:current,tasks:selected},null,2),{flag:'wx',mode:0o600});
   console.log('Резервная копия изменяемых записей:',backup);
   if(current&&current.title!==LESSON1_TITLE)await db.query('UPDATE lessons SET title=$2,updated_at=NOW() WHERE id=$1',[current.id,LESSON1_TITLE]);
   for(const p of plans){
    if(p.action==='archive')await db.query("UPDATE tasks SET archived_at=NOW(),status='draft',updated_at=NOW() WHERE id=$1",[p.task.id]);
    else await db.query('UPDATE tasks SET title=$2,updated_at=NOW() WHERE id=$1',[p.task.id,p.title]);
   }
  });
  console.log('Готово. Уроки, работы учеников и прогресс не удалялись.');
 }else console.log('Отменено.');
}catch(e){console.error('Ошибка:',e.code?explainDbError(e):e.message);process.exitCode=1;}finally{rl.close();await closeDatabase();}
