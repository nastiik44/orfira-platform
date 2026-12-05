import './env.mjs';
import http from 'node:http';
import path from 'node:path';
import {readFile, writeFile, mkdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {ROOT} from './env.mjs';
import {initDatabase, explainDbError} from './db.mjs';
import {auth} from './auth.mjs';
import {groups} from './groups.mjs';
import {media} from './media.mjs';
import {serveDist} from './static.mjs';
import {content} from './content.mjs';
import {send, sendError, routePath, readJSON, originOK} from './http.mjs';

const PORT = Number(process.env.PORT || 3001);
const LEADS_FILE = path.join(ROOT, 'server', 'data', 'leads.json');

// Заявки с формы на лендинге сохраняются в файл (это не пользовательские данные кабинетов).
async function leads(req, res) {
  if (req.method !== 'POST' || routePath(req) !== '/api/leads') return false;
  try {
    if (!originOK(req)) return send(res, 403, {error: 'Недопустимый источник запроса'}), true;
    const d = await readJSON(req, 16000);
    const clean = v => (typeof v === 'string' ? v.trim().slice(0, 1000) : '');
    const lead = {organization: clean(d.organization), name: clean(d.name), email: clean(d.email), phone: clean(d.phone), comment: clean(d.comment)};
    if (!lead.organization || !lead.name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lead.email) || d.consent !== true) {
      send(res, 400, {error: 'Заполните обязательные поля и согласие'});
      return true;
    }
    await mkdir(path.dirname(LEADS_FILE), {recursive: true});
    let all = [];
    try { all = JSON.parse(await readFile(LEADS_FILE, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    all.push({...lead, id: randomUUID(), createdAt: new Date().toISOString()});
    await writeFile(LEADS_FILE, JSON.stringify(all, null, 2));
    send(res, 201, {ok: true, message: 'Заявка сохранена локально'});
  } catch (error) { sendError(res, error, 'Leads'); }
  return true;
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.method === 'GET' && routePath(req) === '/api/health') return send(res, 200, {ok: true});
    if (await auth(req, res)) return;
    if (await groups(req, res)) return;
    if (await media(req, res)) return;
    if (await content(req, res)) return;
    if (await leads(req, res)) return;
    if (await serveDist(req,res)) return;
    send(res, 404, {error: 'Не найдено'});
  } catch (error) {
    sendError(res, error, 'Server');
  }
});

// Большие видео грузятся долго: отключаем лимиты по времени запроса (по умолчанию Node закрывает запрос через 5 минут).
server.requestTimeout = 0;
server.timeout = 0;
server.headersTimeout = 60000;

server.on('error', error => {
  console.error(error.code === 'EADDRINUSE' ? `Порт ${PORT} уже занят. Закройте другой запуск проекта и повторите.` : error.message);
  process.exit(1);
});

initDatabase()
  .then(() => server.listen(PORT, process.env.HOST||'127.0.0.1', () => console.log(`API: http://127.0.0.1:${PORT}  (база данных подключена, таблицы готовы)`)))
  .catch(error => {
    console.error('\n[!] Не удалось подготовить базу данных:\n    ' + explainDbError(error) + '\n');
    process.exit(1);
  });
