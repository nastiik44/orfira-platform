import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {privateLessonAssets,canonicalMediaUrl,clientMediaUrl,clientStages,canReadMedia,canAttachLessonMedia,canAttachSubmissionMedia,mediaReferenceUrl,uploadName} from '../server/media-access.mjs';
import {distPath} from '../server/static.mjs';
const teacher={id:17,role:'teacher'},student={id:21,role:'student'},file='/api/media/'+'a'.repeat(32)+'.mp4',lesson='/videos/bezel-ring.mp4';
const fake=(allowed,check=()=>{})=>({query:async(sql,params)=>{check(sql,params);return {rows:[{allowed}]}}});
test('Учебные видео, модели и постеры находятся вне public',()=>{
 for(const a of privateLessonAssets){assert.equal(existsSync(new URL('../public'+a,import.meta.url)),false);assert.equal(existsSync(new URL('../server/lesson-media'+a,import.meta.url)),true);assert.equal(canonicalMediaUrl(clientMediaUrl(a)),a)}
 assert.equal(clientStages([{id:'a',modelUrl:'/models/bezel-ring.glb'}])[0].modelUrl,'/api/media/lesson/models/bezel-ring.glb');
 assert.equal(clientMediaUrl('/models/diamond-ring.glb'),'/models/diamond-ring.glb');
 assert.equal(mediaReferenceUrl('/videos/bezel-ring-poster.jpg'),lesson);
});
test('Без авторизации, с чужой ролью и обходом пути доступ к защищённому медиа запрещён без SQL',async()=>{
 const db={query:()=>assert.fail('query must not run')};
 for(const user of [null,{id:1,role:'unknown'}])assert.equal(await canReadMedia(db,user,lesson),false);
 for(const p of ['/api/media/lesson/../../.env','/api/media/abc.mp4','/models/not-private.glb'])assert.equal(await canReadMedia(db,student,p),false);
 assert.equal(uploadName(file),'a'.repeat(32)+'.mp4');
});
test('Для преподавателя SQL проверяет владение загрузкой, уроком или заданием',async()=>{
 const db=fake(true,(q,p)=>{assert.match(q,/media_uploads WHERE owner_id=\$1/);assert.match(q,/d.teacher_id=\$1/);assert.match(q,/submissions s JOIN tasks/);assert.deepEqual(p,[17,file,'a'.repeat(32)+'.mp4'])});
 assert.equal(await canReadMedia(db,teacher,file),true);
 assert.equal(await canReadMedia(fake(false),teacher,file),false);
});
test('Для ученика SQL проверяет публикацию и членство в группе либо собственный файл',async()=>{
 const db=fake(true,(q,p)=>{assert.match(q,/l.status='published'/);assert.match(q,/gm.student_id=\$1/);assert.match(q,/s.student_id=\$1/);assert.deepEqual(p,[21,lesson,null])});
 assert.equal(await canReadMedia(db,student,clientMediaUrl('/videos/bezel-ring-poster.jpg')),true);
 assert.equal(await canReadMedia(fake(false),student,lesson),false);
});
test('При сохранении урока нельзя привязать чужую загрузку; вложения ученика ограничены владельцем',async()=>{
 assert.equal(await canAttachLessonMedia(fake(false),teacher,file),false);
 assert.equal(await canAttachLessonMedia(fake(true),teacher,file),true);
 assert.equal(await canAttachLessonMedia(fake(true),student,lesson),false);
 assert.equal(await canAttachSubmissionMedia(fake(false),student,file),false);
 assert.equal(await canAttachSubmissionMedia(fake(true),student,file),true);
 assert.equal(await canAttachSubmissionMedia(fake(true),student,lesson),false);
});
test('Публичный сервер разрешает только безопасные пути внутри dist',()=>{
 assert.equal(distPath('/../server/lesson-media/videos/bezel-ring.mp4','/tmp/dist'),null);
 assert.equal(distPath('/%2e%2e/.env','/tmp/dist'),null);
 assert.equal(distPath('/%5c..%5c.env','/tmp/dist'),null);
 assert.equal(distPath('/.env','/tmp/dist'),null);
 assert.equal(distPath('/assets/file.js?x=1','/tmp/dist'),'/tmp/dist/assets/file.js');
 assert.equal(distPath('/','/tmp/dist'),'/tmp/dist/index.html');
});
