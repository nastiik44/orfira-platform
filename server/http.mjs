import {createHash} from 'node:crypto';
import {pool} from './db.mjs';

export const sha256 = value => createHash('sha256').update(value).digest('hex');
export const fail = (status, message) => Object.assign(new Error(message), {status});
export const routePath = req => (req.url || '').split('?')[0];
export const queryOf = req => new URL(req.url || '/', 'http://localhost').searchParams;

export function send(res, status, data) {
  res.writeHead(status, {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'});
  res.end(JSON.stringify(data));
}

export const tokenOf = req => (req.headers.cookie || '').match(/(?:^|;\s*)orfira_session=([a-f0-9]{64})(?:;|$)/)?.[1];

export async function currentUser(req) {
  const token = tokenOf(req);
  if (!token) return null;
  const {rows} = await pool.query(
    'SELECT u.id, u.email, u.role FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = $1 AND s.expires_at > NOW() AND NOT u.must_change_password',
    [sha256(token)]
  );
  return rows[0] || null;
}

// Защита от запросов с чужих сайтов: Origin должен совпадать с нашим адресом.
export function originOK(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  const allowed = new Set([`http://${req.headers.host}`, `https://${req.headers.host}`]);
  if (process.env.NODE_ENV !== 'production') {
    for (const port of [5173, 5174, 5175]) { allowed.add(`http://localhost:${port}`); allowed.add(`http://127.0.0.1:${port}`); }
  }
  if (process.env.APP_ORIGIN) allowed.add(process.env.APP_ORIGIN);
  return allowed.has(origin);
}

export async function readJSON(req, limit = 262144) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (Buffer.byteLength(raw) > limit) throw fail(413, 'Слишком большой запрос.');
  }
  let value;
  try { value = JSON.parse(raw || '{}'); } catch { throw fail(400, 'Некорректный JSON.'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw fail(400, 'Некорректные данные.');
  return value;
}

export function sendError(res, error, label) {
  if (error.status) return send(res, error.status, {error: error.message});
  console.error(`${label}:`, error);
  return send(res, 500, {error: 'Внутренняя ошибка сервера. Подробности в окне терминала, где запущен сервер.'});
}
