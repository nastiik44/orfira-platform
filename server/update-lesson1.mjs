// Update the selected existing lesson, or create one for an empty account. Never delete existing student work.
import {pool,tx,initDatabase,closeDatabase,explainDbError} from './db.mjs';
import {ROOT} from './env.mjs';
import {access,mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {randomBytes} from 'node:crypto';
import {createInterface} from 'node:readline/promises';
import {lesson1 as v} from './lesson1-data.mjs';
import {lesson1Tasks} from './lesson1-tasks.mjs';
import {LESSON1_ALIASES, LESSON2_TITLE} from './lesson-titles.mjs';
const args=process.argv.slice(2), get=k=>args[args.indexOf(k)+1];
const rl=createInterface({input:process.stdin,output:process.stdout});
const date=()=>{const d=new Date();d.setDate(d.getDate()+14);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};
try{
 for(const u of [v.videoUrl,v.modelUrl,...v.stages.map(s=>s.modelUrl).filter(Boolean)])await access(path.join(ROOT,'server','lesson-media',u));
 await initDatabase();
 const teachers=(await pool.query("SELECT id,email FROM users WHERE role='teacher' ORDER BY id")).rows;
 if(!teachers.length)throw Error('Сначала создайте преподавателя: npm run create-teacher -- ваша_почта');
 const email=args.includes('--teacher')?get('--teacher'):args.find(a=>a.includes('@'));
 let teacher=email?teachers.find(t=>t.email===email.toLowerCase()):teachers.length===1?teachers[0]:null;
 if(!teacher){console.table(teachers);const selected=await rl.question('Введите ID преподавателя: ');teacher=teachers.find(t=>String(t.id)===selected.trim());}
 if(!teacher)throw Error('Преподаватель не найден.');
 const rows=(await pool.query('SELECT l.id,l.title,l.duration,l.video_url,d.title AS discipline FROM lessons l JOIN disciplines d ON d.id=l.discipline_id WHERE d.teacher_id=$1 AND l.archived_at IS NULL ORDER BY l.id',[teacher.id])).rows;
 let selected=null;
 if(rows.length&&!args.includes('--new')){
   console.table(rows.map(({video_url,...r})=>({...r,video:!!video_url})));
   const exact=rows.filter(r=>LESSON1_ALIASES.includes(r.title));
   const id=args.includes('--lesson')?get('--lesson'):await rl.question(`ID первого урока${exact.length===1?' (Enter = '+exact[0].id+')':''}: `);
   selected=rows.find(r=>String(r.id)===String(id.trim()|| (exact.length===1?exact[0].id:'')));
   if(!selected)throw Error('Укажите ID существующего первого урока, либо --new для создания нового.');
 }
 if(!args.includes('--yes')){const confirm=await rl.question(`${selected?'Обновить урок «'+selected.title+'»':'Создать первый урок'} для ${teacher.email}? Введите ДА: `);if(confirm.trim().toUpperCase()!=='ДА'){console.log('Отменено.');process.exitCode=0;throw Object.assign(Error(''),{cancelled:true});}}
 const result=await tx(async db=>{
   let disciplineId,id,groupIds,created=false;
   if(selected){
     const old=(await db.query('SELECT l.* FROM lessons l JOIN disciplines d ON d.id=l.discipline_id WHERE l.id=$1 AND d.teacher_id=$2 AND l.archived_at IS NULL FOR UPDATE OF l',[selected.id,teacher.id])).rows[0];if(!old)throw Error('Урок не найден.');id=old.id;disciplineId=old.discipline_id;
     const tasks=(await db.query('SELECT * FROM tasks WHERE lesson_id=$1',[id])).rows;
     groupIds=(await db.query('SELECT group_id FROM lesson_groups WHERE lesson_id=$1',[id])).rows.map(r=>r.group_id);
     await mkdir(path.join(ROOT,'server','data'),{recursive:true});const backup=path.join(ROOT,'server','data',`lesson1-backup-${id}-${Date.now()}.json`);await writeFile(backup,JSON.stringify({lesson:old,tasks,groupIds},null,2),{flag:'wx',mode:0o600});console.log('Резервная копия:',backup);
     await db.query('UPDATE lessons SET title=$2,description=$3,duration=$4,video_url=$5,video_name=$6,model_url=$7,model_name=$8,stages=$9::jsonb,spots=$10::jsonb,updated_at=NOW() WHERE id=$1',[id,v.title,v.description,v.duration,v.videoUrl,v.videoName,v.modelUrl,v.modelName,JSON.stringify(v.stages),JSON.stringify(v.spots)]);
   }else{
     let groups=(await db.query('SELECT id,name,invite_code FROM study_groups WHERE teacher_id=$1 ORDER BY id',[teacher.id])).rows;
     if(!groups.length)groups=(await db.query('INSERT INTO study_groups(name,teacher_id,invite_code) VALUES($1,$2,$3) RETURNING id,name,invite_code',['ЮД-421',teacher.id,randomBytes(6).toString('hex').toUpperCase()])).rows;
     groupIds=groups.map(g=>g.id);console.table(groups);
     disciplineId=(await db.query('INSERT INTO disciplines(teacher_id,title,description) VALUES($1,$2,$3) ON CONFLICT(teacher_id,title) DO UPDATE SET title=EXCLUDED.title RETURNING id',[teacher.id,'Конструкция ювелирных изделий','Изучение конструкций и технологий моделирования ювелирных изделий.'])).rows[0].id;
     const duplicate=(await db.query('SELECT id FROM lessons WHERE discipline_id=$1 AND archived_at IS NULL AND title=$2',[disciplineId,v.title])).rows[0];if(duplicate)throw Error('Первый урок уже существует. Запустите обновление без --new.');
     id=(await db.query(`INSERT INTO lessons(discipline_id,title,description,duration,status,video_url,video_name,model_url,model_name,stages,spots) VALUES($1,$2,$3,$4,'published',$5,$6,$7,$8,$9::jsonb,$10::jsonb) RETURNING id`,[disciplineId,v.title,v.description,v.duration,v.videoUrl,v.videoName,v.modelUrl,v.modelName,JSON.stringify(v.stages),JSON.stringify(v.spots)])).rows[0].id;
     for(const g of groupIds)await db.query('INSERT INTO lesson_groups(lesson_id,group_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[id,g]);created=true;
   }
   for(const t of lesson1Tasks){
     const retired=(await db.query('SELECT 1 FROM tasks WHERE lesson_id=$1 AND title=$2 AND archived_at IS NOT NULL',[id,t.title])).rowCount;
     if(retired)continue;
     const existing=(await db.query('SELECT k.id,k.title,EXISTS(SELECT 1 FROM submissions s WHERE s.task_id=k.id) AS has_work FROM tasks k WHERE k.lesson_id=$1 AND k.archived_at IS NULL AND k.title=ANY($2::text[]) ORDER BY (k.title=$3) DESC,k.id LIMIT 1',[id,[t.title,t.oldTitle],t.title])).rows[0];
     if(existing?.title===t.title)continue; // do not overwrite teacher edits or submitted answers on repeat runs
     let taskId;
     if(existing&&!existing.has_work){await db.query('UPDATE tasks SET title=$2,questions=$3::jsonb,updated_at=NOW() WHERE id=$1',[existing.id,t.title,JSON.stringify(t.questions)]);taskId=existing.id;}
     else{if(existing?.has_work)console.log('Старое задание с работами сохранено:',existing.title);taskId=(await db.query('INSERT INTO tasks(discipline_id,lesson_id,title,deadline,status,questions) VALUES($1,$2,$3,$4,$5,$6::jsonb) RETURNING id',[disciplineId,id,t.title,date(),groupIds.length?'active':'draft',JSON.stringify(t.questions)])).rows[0].id;}
     for(const g of groupIds)await db.query('INSERT INTO task_groups(task_id,group_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[taskId,g]);
   }
   // Second lesson: create an unpublished template only when no other lesson exists in the discipline.
   if(!args.includes('--skip-lesson2')){const existing=(await db.query('SELECT id FROM lessons WHERE discipline_id=$1 AND archived_at IS NULL AND id<>$2 LIMIT 1',[disciplineId,id])).rows[0];if(!existing){const draft=(await db.query("INSERT INTO lessons(discipline_id,title,description,status) VALUES($1,$2,$3,'draft') RETURNING id",[disciplineId,LESSON2_TITLE,'Добавьте видеозапись, общую GLB-модель и фактические этапы.'])).rows[0];for(const g of groupIds)await db.query('INSERT INTO lesson_groups(lesson_id,group_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[draft.id,g]);}}
   return {id,created};
 });
 console.log(`Готово: урок ${result.id}, ${v.stages.length} этапов и ${v.spots.length} хотспотов. Проверьте публикацию и учебные группы в кабинете.`);
}catch(e){if(!e.cancelled){console.error('Ошибка:',e.status||!e.code?e.message:explainDbError(e));process.exitCode=1;}}finally{rl.close();await closeDatabase();}
