// Обновляет только два теста. Не меняет уроки, практические задания и старые ответы.
import {pool,tx,initDatabase,closeDatabase,explainDbError} from './db.mjs';
import {ROOT} from './env.mjs';
import {lesson1Tasks} from './lesson1-tasks.mjs';
import {lesson2Tasks} from './lesson2-tasks.mjs';
import {LESSON1_ALIASES,LESSON2_ALIASES} from './lesson-titles.mjs';
import {createInterface} from 'node:readline/promises';
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
const rl=createInterface({input:process.stdin,output:process.stdout});
async function pick(rows,label,preferred=[]){
 if(!rows.length)throw Error('Не найдены '+label+'. Сначала добавьте оба урока.');
 console.table(rows);
 const hint=preferred.length===1?String(preferred[0].id):rows.length===1?String(rows[0].id):'';
 const id=(await rl.question(`${label}: ID${hint?' (Enter = '+hint+')':''}: `)).trim()||hint;
 const row=rows.find(r=>String(r.id)===id);if(!row)throw Error('Неверный ID; изменения не внесены.');return row;
}
const deadline=()=>{const d=new Date();d.setDate(d.getDate()+14);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};
try {
 await initDatabase();
 const teachers=(await pool.query("SELECT id,email FROM users WHERE role='teacher' ORDER BY id")).rows;
 const teacher=teachers.length===1?teachers[0]:await pick(teachers,'Преподаватель');
 const lessons=(await pool.query('SELECT l.id,l.title,l.discipline_id,l.status,d.title AS discipline FROM lessons l JOIN disciplines d ON d.id=l.discipline_id WHERE d.teacher_id=$1 AND l.archived_at IS NULL ORDER BY l.id',[teacher.id])).rows;
 const first=await pick(lessons,'Урок 1',lessons.filter(l=>LESSON1_ALIASES.includes(l.title)));
 const remaining=lessons.filter(l=>String(l.id)!==String(first.id)&&String(l.discipline_id)===String(first.discipline_id));
 const second=await pick(remaining,'Урок 2',remaining.filter(l=>LESSON2_ALIASES.includes(l.title)));
 const pairs=[[first,lesson1Tasks[0]],[second,lesson2Tasks[0]]];
 console.table(pairs.map(([l,t])=>({id:l.id,урок:l.title,тест:t.title,вопросов:t.questions.length})));
 if((await rl.question('Обновить только тесты? Введите ДА: ')).trim().toUpperCase()!=='ДА'){console.log('Отменено.');}
 else {
  const results=await tx(async db=>{
   const backup=[];const changes=[];
   for(const [lesson,t] of pairs){
    const own=await db.query('SELECT l.id,l.discipline_id,l.status FROM lessons l JOIN disciplines d ON d.id=l.discipline_id WHERE l.id=$1 AND d.teacher_id=$2 AND l.archived_at IS NULL FOR UPDATE OF l',[lesson.id,teacher.id]);
    if(!own.rowCount)throw Error('Урок изменился после выбора.');
    const row=own.rows[0];
    // Если есть старые работы, создаётся отдельный новый тест. История не меняется.
    const baseTitles=[t.title,...(t.oldTitle?[t.oldTitle]:[]),`${t.title} (6 вопросов)`];
    const tasks=(await db.query('SELECT * FROM tasks WHERE lesson_id=$1 AND archived_at IS NULL AND title=ANY($2::text[]) ORDER BY id FOR UPDATE',[lesson.id,baseTitles])).rows;
    for(const k of tasks){
     const groupIds=(await db.query('SELECT group_id FROM task_groups WHERE task_id=$1 ORDER BY group_id',[k.id])).rows.map(g=>g.group_id);
     backup.push({task:k,groupIds});
    }
    let target=null,exact=null;
    const questions=JSON.stringify(t.questions);
    for(const k of tasks){
     const check=(await db.query('SELECT questions=$2::jsonb AS same, EXISTS(SELECT 1 FROM submissions WHERE task_id=$1) AS has_work FROM tasks WHERE id=$1',[k.id,questions])).rows[0];
     if(check.same){exact=k;break;}
     if(!check.has_work&&!target)target=k;
    }
    if(exact){changes.push({урок:lesson.id,тест:exact.id,действие:'Уже обновлён'});continue;}
    if(target){await db.query('UPDATE tasks SET questions=$2::jsonb, updated_at=NOW() WHERE id=$1',[target.id,questions]);changes.push({урок:lesson.id,тест:target.id,действие:'Обновлён (без работ)'});continue;}
    const groups=(await db.query('SELECT group_id FROM lesson_groups WHERE lesson_id=$1 ORDER BY group_id',[lesson.id])).rows;
    const title=tasks.length?`${t.title} (6 вопросов)`:t.title;
    const newTask=(await db.query('INSERT INTO tasks(discipline_id,lesson_id,title,deadline,status,questions) VALUES($1,$2,$3,$4,$5,$6::jsonb) RETURNING id',[row.discipline_id,row.id,title,deadline(),row.status==='published'&&groups.length?'active':'draft',questions])).rows[0];
    for(const g of groups)await db.query('INSERT INTO task_groups(task_id,group_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[newTask.id,g.group_id]);
    changes.push({урок:lesson.id,тест:newTask.id,действие:tasks.length?'Новый тест, старые работы сохранены':'Создан'});
   }
   await mkdir(path.join(ROOT,'server','data'),{recursive:true});
   const file=path.join(ROOT,'server','data',`tests-backup-${Date.now()}.json`);
   await writeFile(file,JSON.stringify(backup,null,2),{flag:'wx',mode:0o600});
   return {file,changes};
  });
  console.table(results.changes);console.log('Резервная копия:',results.file);console.log('Готово. Перезапустите API и откройте задания.');
 }
}catch(e){console.error('Ошибка:',e.code?explainDbError(e):e.message);process.exitCode=1;}finally{rl.close();await closeDatabase();}
