// Protected assets bundled with the course; marketing/demo models remain public.
export const privateLessonAssets=Object.freeze([
 '/videos/bezel-ring.mp4','/videos/prong-ring.mp4','/videos/bezel-ring-poster.jpg','/videos/prong-ring-poster.jpg',
 '/models/bezel-ring.glb','/models/prong-ring.glb',
 ...[3,4,5,6].map(n=>`/models/orfira-lesson1-stage-0${n}.glb`)
]);
export const isPrivateLessonAsset=url=>privateLessonAssets.includes(url);
export const canonicalMediaUrl=url=>typeof url==='string'&&url.startsWith('/api/media/lesson/')?url.slice('/api/media/lesson'.length):url;
export const clientMediaUrl=url=>isPrivateLessonAsset(url)?'/api/media/lesson'+url:url||'';
export const clientStages=stages=>(stages||[]).map(s=>({...s,modelUrl:clientMediaUrl(s.modelUrl)}));
export const mediaReferenceUrl=url=>url?.endsWith('-poster.jpg')?url.replace('-poster.jpg','.mp4'):url;
export const uploadName=url=>/^\/api\/media\/([a-f0-9]{32}\.[a-z0-9]{2,5})$/.exec(url||'')?.[1]||null;
const lessonMatch=`(l.video_url=$2 OR l.model_url=$2 OR EXISTS (SELECT 1 FROM jsonb_array_elements(l.stages) st WHERE st->>'modelUrl'=$2))`;
const ownLesson=`SELECT 1 FROM lessons l JOIN disciplines d ON d.id=l.discipline_id WHERE d.teacher_id=$1 AND l.archived_at IS NULL AND ${lessonMatch}`;
const studentLesson=`SELECT 1 FROM lessons l JOIN lesson_groups lg ON lg.lesson_id=l.id JOIN group_members gm ON gm.group_id=lg.group_id WHERE gm.student_id=$1 AND l.status='published' AND l.archived_at IS NULL AND ${lessonMatch}`;
const ownUpload=`SELECT 1 FROM media_uploads WHERE owner_id=$1 AND file_name=$3`;
const ownSubmission=`SELECT 1 FROM submissions s WHERE s.student_id=$1 AND s.attachment_url=$2`;
const teacherSubmission=`SELECT 1 FROM submissions s JOIN tasks k ON k.id=s.task_id JOIN disciplines d ON d.id=k.discipline_id WHERE d.teacher_id=$1 AND s.attachment_url=$2`;
async function any(db,sql,user,url){
 const {rows}=await db.query(`SELECT EXISTS(${sql}) AS allowed`,[user.id,url,uploadName(url)]);
 return rows[0]?.allowed===true;
}
// Все запросы включают проверку владельца файла и связи с учебными записями.
export async function canReadMedia(db,user,raw){
 if(!user||!['teacher','student'].includes(user.role))return false;
 const url=mediaReferenceUrl(canonicalMediaUrl(raw));
 if(!isPrivateLessonAsset(url)&&!uploadName(url))return false;
 const clauses=[ownUpload,user.role==='teacher'?ownLesson:studentLesson,user.role==='teacher'?teacherSubmission:ownSubmission];
 return any(db,clauses.join(' UNION ALL '),user,url);
}
export async function canAttachLessonMedia(db,user,raw){
 if(user?.role!=='teacher')return false;
 const url=canonicalMediaUrl(raw);
 if(!url)return true;
 if(/^\/models\/[\w.\-]+\.glb$/.test(url)&&!isPrivateLessonAsset(url))return true;
 if(!isPrivateLessonAsset(url)&&!uploadName(url))return false;
 return any(db,`${ownUpload} UNION ALL ${ownLesson}`,user,url);
}
export async function canAttachSubmissionMedia(db,user,url){
 if(!url)return true;
 if(user?.role!=='student'||!uploadName(url))return false;
 return any(db,`${ownUpload} UNION ALL ${ownSubmission}`,user,url);
}
