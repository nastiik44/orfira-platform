// НЕОБЯЗАТЕЛЬНО: демо-данные для быстрой проверки (npm run seed).
// Создаёт преподавателя, студента, дисциплину, группу, урок с 3D-моделью и задание.
// Студент намеренно НЕ добавляется в группу — вступление по коду показывается на демонстрации.
import {randomBytes} from 'node:crypto';
import {createUser, closeDatabase, pool, initDatabase} from './auth.mjs';
import {explainDbError} from './db.mjs';

const TEACHER = {email: 'teacher@orfira.local', password: 'teacher12345'};
const STUDENT = {email: 'student@orfira.local', password: 'student12345'};

try {
  await initDatabase();
  const exists = await pool.query('SELECT id FROM users WHERE email = $1', [TEACHER.email]);
  if (exists.rowCount) {
    console.log('Демо-данные уже созданы ранее (teacher@orfira.local найден). Ничего не изменено.');
  } else {
    const teacher = await createUser(TEACHER.email, TEACHER.password, 'teacher');
    await createUser(STUDENT.email, STUDENT.password, 'student');
    const code = randomBytes(6).toString('hex').toUpperCase();
    await pool.query('INSERT INTO study_groups(name, teacher_id, invite_code) VALUES($1,$2,$3)', ['ЮД-421', teacher.id, code]);
    console.log('Демо-данные созданы.');
    console.log(`  Преподаватель: ${TEACHER.email} / ${TEACHER.password}`);
    console.log(`  Студент:       ${STUDENT.email} / ${STUDENT.password}`);
    console.log(`  Группа ЮД-421, код приглашения: ${code}`);
    console.log('Для добавления первого урока: npm run seed:content -- teacher@orfira.local --yes');
  }
} catch (error) {
  console.error('Ошибка:', error.status ? error.message : explainDbError(error));
  process.exitCode = 1;
} finally {
  await closeDatabase();
}
