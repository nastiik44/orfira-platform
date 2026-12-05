// Создание аккаунта преподавателя:
//   npm run create-teacher -- teacher@example.com            (пароль спросит, ввод скрыт)
//   npm run create-teacher -- teacher@example.com MyPass123  (пароль в команде)
import {createUser, closeDatabase, initDatabase} from './auth.mjs';
import {explainDbError} from './db.mjs';

const email = process.argv[2];
if (!email) {
  console.error('Использование: npm run create-teacher -- teacher@example.com [пароль]');
  process.exit(1);
}

function askHidden(prompt) {
  return new Promise(resolve => {
    process.stdout.write(prompt);
    if (!process.stdin.isTTY) { // пароль передан через конвейер
      let buffer = '';
      process.stdin.setEncoding('utf8');
      process.stdin.on('data', chunk => (buffer += chunk));
      process.stdin.on('end', () => resolve(buffer.split(/\r?\n/)[0]));
      return;
    }
    let value = '';
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.setEncoding('utf8');
    const onData = chunk => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n' || ch === '\u0004') {
          process.stdin.setRawMode(false);
          process.stdin.pause();
          process.stdin.off('data', onData);
          process.stdout.write('\n');
          return resolve(value);
        }
        if (ch === '\u0003') process.exit(130);
        if (ch === '\u007f' || ch === '\b') value = value.slice(0, -1);
        else value += ch;
      }
    };
    process.stdin.on('data', onData);
  });
}

try {
  const password = process.argv[3] || await askHidden('Пароль преподавателя (не менее 8 символов, ввод скрыт): ');
  await initDatabase();
  const user = await createUser(email, password, 'teacher', true);
  console.log('Преподаватель создан:', user.email);
} catch (error) {
  console.error('Ошибка создания преподавателя:', error.status ? error.message : explainDbError(error));
  process.exitCode = 1;
} finally {
  await closeDatabase();
}
