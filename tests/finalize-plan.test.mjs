import {test} from 'node:test';
import assert from 'node:assert/strict';
import {isFirstLesson,isSolitaire,planTasks} from '../server/finalize-plan.mjs';
import {lesson1Tasks} from '../server/lesson1-tasks.mjs';
import {LESSON1_TITLE} from '../server/lesson-titles.mjs';
const old={id:1,lesson_id:7,lesson_title:'Конструкция кольца-солитёра',title:'Тест',questions:[{type:'Тест',title:'Старый вопрос'}]};
const current={id:2,lesson_id:8,lesson_title:'Построение кольца с глухим кастом',title:lesson1Tasks[0].title,questions:lesson1Tasks[0].questions};
test('Переименование охватывает только урок с глухим кастом, а не урок-солитёр',()=>{
 assert.equal(isFirstLesson({title:'Построение кольца с глухим кастом'}),true);
 assert.equal(isFirstLesson({title:LESSON1_TITLE}),true);
 assert.equal(isFirstLesson({title:'Конструкция кольца Солитера'}),false);
 assert.equal(isSolitaire('Тест: КОНСТРУКЦИЯ КОЛЬЦА-СОЛИТЁРА'),true);
});
test('Устаревший тест скрывается; новый тест, практическая работа и уже архивная запись не меняются',()=>{
 const list=[old,current,{...old,id:3,questions:[{type:'3D-модель'}]},{...old,id:4,archived_at:'2026-12-05'}];
 assert.deepEqual(planTasks(list,8).map(p=>[p.task.id,p.action]),[[1,'archive']]);
});
test('Если новый тест из шести вопросов ошибочно носит старое название, он сохраняется и переименовывается',()=>{
 const mislabeled={...current,title:'Тест: конструкция кольца-солитёра'};
 assert.deepEqual(planTasks([mislabeled],8).map(p=>[p.task.id,p.action,p.title]),[[2,'rename',lesson1Tasks[0].title]]);
 assert.deepEqual(planTasks([mislabeled,{...current,id:5}],8).map(p=>[p.task.id,p.action]),[[2,'archive']]);
});

test('Оба названных задания солитера архивируются независимо от типа и наличия работ',()=>{
 const rows=[
 {...old,id:11,title:'Короткое задание по теме «Конструкция кольца-солитёра»',questions:[{type:'Развернутый ответ'}]},
 {...old,id:12,title:'Задание по теме «Конструкция кольца-солитёра»',questions:[{type:'3D-модель'}]},
 {...current,id:13}
 ];
 assert.deepEqual(planTasks(rows,8).map(p=>[p.task.id,p.action]),[[11,'archive'],[12,'archive']]);
});
test('Задание с обязательной загрузкой собственной модели архивируется, а анализ модели урока остаётся',()=>{
 const rows=[
 {...current,id:21,title:'Собственная модель',questions:[{type:'3D-модель',title:'Загрузите собственную 3D-модель'}]},
 {...current,id:22,title:'Анализ',questions:[{type:'3D-модель',title:'Рассмотрите модель урока'}]}
 ];
 assert.deepEqual(planTasks(rows,8).map(p=>[p.task.id,p.action]),[[21,'archive']]);
});
