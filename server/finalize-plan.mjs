import {isDeepStrictEqual} from 'node:util';
import {lesson1Tasks} from './lesson1-tasks.mjs';
import {LESSON1_TITLE} from './lesson-titles.mjs';
export const normalizedTitle=value=>String(value||'').toLowerCase().replace(/ё/g,'е').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const oldTitle=normalizedTitle('Построение кольца с глухим кастом');
const newTitle=normalizedTitle(LESSON1_TITLE);
export const isFirstLesson=lesson=>[oldTitle,newTitle].includes(normalizedTitle(lesson.title));
export const isSolitaire=value=>normalizedTitle(value).includes('конструкция кольца солитера');
export const pureTest=task=>Array.isArray(task.questions)&&task.questions.length>0&&task.questions.every(q=>q.type==='Тест');
const retiredTitles=new Set([
 normalizedTitle('Короткое задание по теме «Конструкция кольца-солитёра»'),
 normalizedTitle('Задание по теме «Конструкция кольца-солитёра»')
]);
export const explicitlyRetired=task=>retiredTitles.has(normalizedTitle(task.title));
// Только явное требование предоставить собственную 3D-модель; задания по просмотру модели урока сохраняются.
export const requiresOwnModel=task=>[{title:task.title},...(Array.isArray(task.questions)?task.questions:[])].some(q=>{
 const value=normalizedTitle(`${q.title||''} ${q.description||''}`);
 return !/(?:если|при наличии|необязательно|по желанию)/u.test(value)&&
 /(?:загрузите|прикрепите|приложите|предоставьте|отправьте)\s+(?:файл\s+)?(?:свою|собственную|своей|собственной)\s+3d\s+модел/u.test(value);
});
export function planTasks(tasks,firstId){
 const same=(t)=>firstId!=null&&String(t.lesson_id)===String(firstId)&&isDeepStrictEqual(t.questions,lesson1Tasks[0].questions);
 const candidates=tasks.filter(t=>!t.archived_at&&(explicitlyRetired(t)||requiresOwnModel(t)||(pureTest(t)&&(isSolitaire(t.lesson_title)||isSolitaire(t.title)))));
 const good=tasks.filter(t=>!t.archived_at&&same(t)&&!candidates.includes(t));
 const rescue=!good.length?candidates.find(t=>same(t)&&!explicitlyRetired(t)&&!requiresOwnModel(t)&&!isSolitaire(t.lesson_title)):null;
 return candidates.map(t=>({task:t,action:t===rescue?'rename':'archive',title:t===rescue?lesson1Tasks[0].title:t.title}));
}
