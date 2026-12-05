// Только переименование выбранных уроков. Без изменения контента или работ.
import {pool, tx, initDatabase, closeDatabase, explainDbError} from './db.mjs';
import {createInterface} from 'node:readline/promises';
import {LESSON1_TITLE, LESSON2_TITLE, LESSON1_ALIASES, LESSON2_ALIASES} from './lesson-titles.mjs';
const rl=createInterface({input:process.stdin,output:process.stdout});
async function choose(rows, label, aliases, optional=false){
 const matches=rows.filter(r=>aliases.includes(r.title));
 const hint=matches.length===1?` (Enter = ${matches[0].id})`:'';
 const input=(await rl.question(`${label}: ID${hint}${optional?' (0 = пропустить)':''}: `)).trim();
 if(optional&&input==='0')return null;
 const id=input||(matches.length===1?String(matches[0].id):'');
 const chosen=rows.find(r=>String(r.id)===id);
 if(!chosen)throw Error('Неверный ID урока. Изменения не внесены.');
 return chosen;
}
try{
 await initDatabase();
 const teachers=(await pool.query("SELECT id,email FROM users WHERE role='teacher' ORDER BY id")).rows;
 if(!teachers.length)throw Error('В базе нет преподавателей.');
 let teacher=teachers[0];
 if(teachers.length>1){console.table(teachers);const id=(await rl.question('ID преподавателя: ')).trim();teacher=teachers.find(t=>String(t.id)===id);}
 if(!teacher)throw Error('Преподаватель не найден.');
 const rows=(await pool.query('SELECT l.id,l.title,d.title AS discipline FROM lessons l JOIN disciplines d ON d.id=l.discipline_id WHERE d.teacher_id=$1 AND l.archived_at IS NULL ORDER BY l.id',[teacher.id])).rows;
 if(!rows.length)throw Error('Уроков пока нет. Создайте их через редактор или npm run seed:content.');
 console.table(rows);
 const first=await choose(rows,'Первый урок',LESSON1_ALIASES);
 const remaining=rows.filter(r=>r.id!==first.id);
 const second=remaining.length?await choose(remaining,'Второй урок',LESSON2_ALIASES,true):null;
 const changes=[[first,LESSON1_TITLE],...(second?[[second,LESSON2_TITLE]]:[])];
 console.table(changes.map(([r,title])=>({id:r.id,было:r.title,станет:title})));
 if((await rl.question('Подтвердите изменение названий словом ДА: ')).trim().toUpperCase()==='ДА'){
  await tx(async db=>{for(const [r,title] of changes){if(r.title===title)continue;const result=await db.query('UPDATE lessons l SET title=$1,updated_at=NOW() FROM disciplines d WHERE l.discipline_id=d.id AND d.teacher_id=$2 AND l.id=$3 AND l.title=$4 AND l.archived_at IS NULL',[title,teacher.id,r.id,r.title]);if(result.rowCount!==1)throw Error('Урок изменился после выбора. Повторите команду.');}});
  console.log('Готово. Названия обновлены. Содержание уроков сохранено.');
 }else console.log('Отменено.');
 if(!second)console.log('Второй урок не изменён: выберите его позднее или создайте через редактор.');
}catch(e){console.error('Ошибка:',e.code?explainDbError(e):e.message);process.exitCode=1;}finally{rl.close();await closeDatabase();}
