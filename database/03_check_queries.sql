-- Запросы для проверки данных в pgAdmin (Query Tool, база orfira).
SELECT id, email, role, created_at FROM users ORDER BY id;
SELECT id, name, teacher_id, invite_code FROM study_groups ORDER BY id;
SELECT g.name AS "группа", u.email AS "студент", m.joined_at FROM group_members m JOIN study_groups g ON g.id=m.group_id JOIN users u ON u.id=m.student_id ORDER BY m.joined_at;
SELECT id, title, teacher_id FROM disciplines ORDER BY id;
SELECT l.id, l.title, l.status, d.title AS "дисциплина" FROM lessons l JOIN disciplines d ON d.id=l.discipline_id ORDER BY l.id;
SELECT t.id, t.title, t.status, t.deadline FROM tasks t ORDER BY t.id;
SELECT s.id, u.email AS "студент", t.title AS "задание", s.status, s.grade, s.comment FROM submissions s JOIN users u ON u.id=s.student_id JOIN tasks t ON t.id=s.task_id ORDER BY s.id;
SELECT p.lesson_id, u.email AS "студент", p.percent, p.completed FROM lesson_progress p JOIN users u ON u.id=p.student_id ORDER BY p.updated_at DESC;
