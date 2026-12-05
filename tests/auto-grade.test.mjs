import {test} from 'node:test';
import assert from 'node:assert/strict';
import {canAutoGrade,gradeQuiz,validateQuizAnswers} from '../server/auto-grade.mjs';
import {lesson1Tasks} from '../server/lesson1-tasks.mjs';
import {lesson2Tasks} from '../server/lesson2-tasks.mjs';
const all=[lesson1Tasks,lesson2Tasks];
for(const [i,tasks] of all.entries()){
 const q=tasks[0].questions;
 const makeAnswers=n=>Object.fromEntries(q.map((x,j)=>[j,j<n?x.correctIndex:(x.correctIndex+1)%x.options.length]));
 test(`Урок ${i+1}: ровно 6 вопросов и 4 варианта с одним ключом`,()=>{assert.equal(q.length,6);assert.ok(canAutoGrade(q));assert.ok(q.every(x=>x.options.length===4));});
 test(`Урок ${i+1}: результат и ошибки для всех возможных чисел правильных ответов`,()=>{for(let n=0;n<=6;n++){const a=makeAnswers(n);assert.equal(validateQuizAnswers(q,a),true);const r=gradeQuiz(q,a);assert.equal(r.correct,n);assert.equal(r.total,6);assert.equal('grade' in r,false);assert.equal(r.items.length,6);for(let j=0;j<6;j++){assert.deepEqual(r.items[j],{index:j,selectedIndex:a[j],correctIndex:q[j].correctIndex,correct:j<n});}}});
 test(`Урок ${i+1}: незаполненные, текстовые, лишние и недопустимые ответы отклоняются`,()=>{const a=makeAnswers(6);assert.throws(()=>gradeQuiz(q,{}),RangeError);assert.throws(()=>gradeQuiz(q,{...a,0:'1'}),RangeError);assert.throws(()=>gradeQuiz(q,{...a,0:-1}),RangeError);assert.throws(()=>gradeQuiz(q,{...a,0:4}),RangeError);assert.throws(()=>gradeQuiz(q,{...a,6:0}),RangeError);});
 test(`Урок ${i+1}: практическая работа не оценивается автоматически`,()=>{assert.equal(canAutoGrade(tasks[1].questions),false);assert.equal(gradeQuiz(tasks[1].questions,{0:'ответ'}),null);});
}
test('Некорректные ключи, дублирующиеся варианты и смешанные задания не автопроверяются',()=>{const q=lesson1Tasks[0].questions;assert.equal(canAutoGrade([]),false);assert.equal(canAutoGrade([{...q[0],correctIndex:null}]),false);assert.equal(canAutoGrade([{...q[0],options:['A','A'],correctIndex:0}]),false);assert.equal(canAutoGrade([...q,{type:'Развернутый ответ',title:'Объясните'}]),false);});
