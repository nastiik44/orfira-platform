import test from 'node:test';
import assert from 'node:assert/strict';
import {archiveLesson,archiveTask} from '../server/archive-content.mjs';
test('Урок архивируется вместе со своими связанными заданиями, без DELETE',async()=>{
 const calls=[];const db={query:async(sql,params)=>{calls.push({sql,params});return {rows:[{id:7}],rowCount:1}}};
 assert.equal(await archiveLesson(db,3,7),true);
 assert.equal(calls.length,3);
 assert.match(calls[0].sql,/d.teacher_id=\$2/);
 assert.match(calls[0].sql,/FOR UPDATE OF l/);
 assert.deepEqual(calls[0].params,[7,3]);
 assert.match(calls[1].sql,/UPDATE lessons SET archived_at/);
 assert.match(calls[2].sql,/k.lesson_id=\$1.*d.teacher_id=\$2/);
 assert.deepEqual(calls[2].params,[7,3]);
 assert.ok(calls.every(c=>! /\bDELETE\b/i.test(c.sql)));
});
test('Чужой или архивный урок не изменяется',async()=>{
 let count=0;const db={query:async()=>{count++;return {rows:[]}}};
 assert.equal(await archiveLesson(db,3,7),false);assert.equal(count,1);
});
test('Удаление задания архивирует только запись преподавателя',async()=>{
 const db={query:async(sql,params)=>{assert.match(sql,/d.teacher_id=\$2/);assert.match(sql,/k.archived_at IS NULL/);assert.match(sql,/UPDATE tasks/);assert.deepEqual(params,[8,3]);return {rowCount:1}}};
 assert.equal(await archiveTask(db,3,8),true);
 assert.equal(await archiveTask({query:async()=>({rowCount:0})},3,8),false);
});
