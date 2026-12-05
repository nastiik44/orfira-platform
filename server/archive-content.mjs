// Удаление из кабинетов без уничтожения истории обучения.
export async function archiveLesson(db,teacherId,id){
 const {rows}=await db.query(`SELECT l.id FROM lessons l JOIN disciplines d ON d.id=l.discipline_id
  WHERE l.id=$1 AND d.teacher_id=$2 AND l.archived_at IS NULL FOR UPDATE OF l`,[id,teacherId]);
 if(!rows.length)return false;
 await db.query("UPDATE lessons SET archived_at=NOW(),status='draft',updated_at=NOW() WHERE id=$1",[id]);
 await db.query(`UPDATE tasks k SET archived_at=NOW(),status='draft',updated_at=NOW()
  FROM disciplines d WHERE k.lesson_id=$1 AND k.discipline_id=d.id AND d.teacher_id=$2 AND k.archived_at IS NULL`,[id,teacherId]);
 return true;
}
export async function archiveTask(db,teacherId,id){
 const {rowCount}=await db.query(`UPDATE tasks k SET archived_at=NOW(),status='draft',updated_at=NOW()
  FROM disciplines d WHERE k.id=$1 AND k.discipline_id=d.id AND d.teacher_id=$2 AND k.archived_at IS NULL`,[id,teacherId]);
 return rowCount>0;
}
