import test from 'node:test';
import assert from 'node:assert/strict';
import {passwordsMatch} from '../server/registration.mjs';
import {filterStudents} from '../src/lib/student-filter.mjs';
test('Регистрация: подтверждение обязательно и должно совпадать',()=>{
 assert.equal(passwordsMatch('abcdefgh','abcdefgh'),true);
 assert.equal(passwordsMatch('abcdefgh','abcdefgi'),false);
 assert.equal(passwordsMatch('abcdefgh',undefined),false);
 assert.equal(passwordsMatch(undefined,undefined),false);
});
const students=[{id:1,email:'one@example.com',groupIds:['21'],submitted:0},{id:2,email:'two@example.com',groupIds:[22],submitted:1},{id:3,email:'three@example.com',groupIds:['21',22],submitted:0}];
test('Фильтр по ID группы включает учеников без работ и с несколькими группами',()=>{
 assert.deepEqual(filterStudents(students,'21','').map(x=>x.id),[1,3]);
 assert.deepEqual(filterStudents(students,'22','').map(x=>x.id),[2,3]);
 assert.equal(filterStudents(students,'Все группы','').length,3);
});
test('Поиск по почте работает совместно с фильтром группы',()=>{
 assert.deepEqual(filterStudents(students,'21',' ONE ').map(x=>x.id),[1]);
 assert.deepEqual(filterStudents(students,'22','ONE'),[]);
});
