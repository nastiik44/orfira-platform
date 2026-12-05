import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {lesson1} from '../server/lesson1-data.mjs';
import {lesson1Tasks} from '../server/lesson1-tasks.mjs';
import {parseTime,makeChapters,activeChapter} from '../src/lib/chapters.mjs';
test('8 continuous chapters, exact ranges and corresponding fallback models',()=>{
 const expected=[0,16,91,150,450,777,1140,1248,1343];assert.equal(lesson1.stages.length,8);
 lesson1.stages.forEach((s,i)=>{assert.equal(parseTime(s.time),expected[i]);assert.equal(parseTime(s.endTime),expected[i+1]);assert.equal(Boolean(s.modelUrl),i>=2&&i<=5);});
 const {chapters}=makeChapters(lesson1.stages,1343.4);for(let i=0;i<8;i++){assert.equal(activeChapter(chapters,expected[i]).id,lesson1.stages[i].id);assert.equal(activeChapter(chapters,expected[i+1]-.1).id,lesson1.stages[i].id);}
 assert.equal(chapters.at(-1).end,1343.4);
});
test('all 8 hotspots belong to exactly one correct stage and use normalized finite coordinates',()=>{assert.equal(lesson1.spots.length,8);for(const s of lesson1.stages){const points=lesson1.spots.filter(p=>p.stageId===s.id);assert.equal(points.length,1);assert.equal(points[0].position.length,3);assert.ok(points[0].position.every(p=>Number.isFinite(p)&&Math.abs(p)<=1.401));}});
test('included assets exist, models have valid GLB signature',()=>{for(const s of [lesson1.modelUrl,...lesson1.stages.map(s=>s.modelUrl).filter(Boolean)]){const f=new URL('../server/lesson-media'+s,import.meta.url);assert.ok(existsSync(f));const bytes=readFileSync(f);assert.equal(bytes.subarray(0,4).toString(),'glTF');assert.equal(bytes.readUInt32LE(8),bytes.length);}assert.ok(existsSync(new URL('../server/lesson-media'+lesson1.videoUrl,import.meta.url)));assert.ok(existsSync(new URL('../server/lesson-media/videos/bezel-ring-poster.jpg',import.meta.url)));});
test('first lesson tests have valid choices and correct indices',()=>{assert.equal(lesson1Tasks.length,2);for(const q of lesson1Tasks[0].questions){assert.equal(q.options.length,4);assert.ok(q.correctIndex>=0&&q.correctIndex<q.options.length);assert.equal(new Set(q.options).size,4);}});
test('no chapters, missing duration and duplicate starts handled',()=>{assert.equal(makeChapters([],0).chapters.length,0);assert.equal(makeChapters([{name:'a',time:'00:00',endTime:'00:16'},{name:'b',time:'00:00'}],16).chapters.length,1);});
