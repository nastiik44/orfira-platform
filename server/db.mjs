import './env.mjs';
import pg from 'pg';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {ROOT} from './env.mjs';

// BIGINT (id, COUNT) приходит из pg строкой — превращаем в число, для учебного проекта это безопасно.
pg.types.setTypeParser(20, value => parseInt(value, 10));
// DATE приходит строкой 'ГГГГ-ММ-ДД' (без сдвига из-за часовых поясов).
pg.types.setTypeParser(1082, value => value);

// Облачная база (Neon и т.п.): достаточно одной строки DATABASE_URL в .env.
// Иначе используются отдельные параметры PGHOST/PGPORT/... (локальный PostgreSQL).
const cloudUrl = (process.env.DATABASE_URL || '')
  .replace(/([?&])channel_binding=[^&]*&?/, '$1').replace(/[?&]$/, '');
export const pool = new pg.Pool({
  ...(cloudUrl
    ? {connectionString: cloudUrl, ssl: /sslmode=/.test(cloudUrl) ? undefined : {rejectUnauthorized: true}}
    : {
        host: process.env.PGHOST || '127.0.0.1',
        port: Number(process.env.PGPORT || 5432),
        database: process.env.PGDATABASE || 'orfira',
        user: process.env.PGUSER || 'postgres',
        password: process.env.PGPASSWORD
      }),
  max: 5,
  idleTimeoutMillis: 20000,
  connectionTimeoutMillis: 20000 // бесплатный Neon «просыпается» после простоя до нескольких секунд
});
pool.on('error', error => console.error('PostgreSQL (idle client):', error.message));

// Создаёт таблицы из database/01_orfira_schema.sql (если их ещё нет).
export async function initDatabase() {
  const sql = await readFile(path.join(ROOT, 'database', '01_orfira_schema.sql'), 'utf8');
  await pool.query(sql);
  await pool.query('DELETE FROM sessions WHERE expires_at < NOW()');
  await migrateDeadline();
}

// В старых базах срок сдачи был текстом. Переводим его в настоящую дату; неразборчивый текст становится пустым.
async function migrateDeadline() {
  const {rows} = await pool.query("SELECT data_type FROM information_schema.columns WHERE table_name = 'tasks' AND column_name = 'deadline'");
  if (!rows.length || rows[0].data_type === 'date') return;
  await pool.query('ALTER TABLE tasks ALTER COLUMN deadline DROP DEFAULT');
  await pool.query('ALTER TABLE tasks ALTER COLUMN deadline DROP NOT NULL');
  try {
    // Одним запросом, чтобы временная функция и ALTER выполнялись в одном соединении.
    await pool.query(`
      CREATE OR REPLACE FUNCTION pg_temp.orfira_to_date(t text) RETURNS date AS $f$
      BEGIN
        IF t ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN RETURN t::date; END IF;
        IF t ~ '^[0-9]{2}[.][0-9]{2}[.][0-9]{4}$' THEN RETURN to_date(t, 'DD.MM.YYYY'); END IF;
        RETURN NULL;
      EXCEPTION WHEN others THEN RETURN NULL;
      END; $f$ LANGUAGE plpgsql;
      ALTER TABLE tasks ALTER COLUMN deadline TYPE date USING pg_temp.orfira_to_date(deadline::text);`);
    console.log('База: срок сдачи заданий переведён в тип DATE.');
  } catch (error) {
    // Не критично: сервер продолжит работать и с текстовым полем.
    console.warn('Не удалось перевести срок сдачи в тип DATE (работа продолжится):', error.message);
  }
}

// Транзакция: если внутри ошибка — все изменения откатываются.
export async function tx(work) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* ignore */ }
    throw error;
  } finally {
    client.release();
  }
}

export async function closeDatabase() { await pool.end(); }

// Понятное объяснение типичных ошибок подключения.
export function explainDbError(error) {
  const code = error.code || '';
  const text = error.message || String(error);
  if (code === 'ENOTFOUND') return 'Не найден адрес базы данных. Проверьте строку DATABASE_URL в .env (скопируйте её из Neon заново) и подключение к интернету.';
  if (code === 'ETIMEDOUT' || text.includes('timeout')) return 'База не ответила вовремя. Для Neon это бывает при «пробуждении» — запустите проект ещё раз. Проверьте интернет.';
  if (text.includes('SSL') || text.includes('ssl')) return 'Ошибка защищённого соединения с базой. В DATABASE_URL должно быть ?sslmode=require.';
  if (code === 'ECONNREFUSED') return 'Не удалось подключиться к PostgreSQL (127.0.0.1:5432). Сервер PostgreSQL не запущен или в .env указан неверный PGPORT.';
  if (code === '28P01') return 'PostgreSQL отклонил пароль. Проверьте PGUSER и PGPASSWORD в файле .env.';
  if (code === '3D000') return `База данных «${process.env.PGDATABASE || 'orfira'}» не найдена. Создайте её в pgAdmin (Databases → Create → Database).`;
  if (code === '42501') return 'У пользователя БД нет прав создавать таблицы. Используйте пользователя postgres или выдайте права на схему public.';
  if (text.includes('client password must be a string')) return 'В .env не задан PGPASSWORD. Скопируйте .env.example в .env и впишите DATABASE_URL (Neon) или PGPASSWORD (локальная база).';
  return text;
}
