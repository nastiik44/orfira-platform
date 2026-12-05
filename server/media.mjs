// Простое файловое хранилище: файлы лежат в server/uploads, в БД хранится только ссылка.
import {createWriteStream, createReadStream} from 'node:fs';
import {mkdir, rm, stat} from 'node:fs/promises';
import {Transform} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {randomBytes} from 'node:crypto';
import path from 'node:path';
import {ROOT} from './env.mjs';
import {pool} from './db.mjs';
import {canReadMedia,isPrivateLessonAsset,canonicalMediaUrl,uploadName} from './media-access.mjs';
import {fail, send, sendError, routePath, queryOf, currentUser, originOK} from './http.mjs';

const DIR = process.env.MEDIA_UPLOAD_DIR ? path.resolve(ROOT,process.env.MEDIA_UPLOAD_DIR) : path.join(ROOT, 'server', 'uploads');
const LESSON_DIR=path.join(ROOT,'server','lesson-media');
const LIMIT = 2 * 1024 * 1024 * 1024; // 2 ГБ на файл
const TYPES = {
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.m4v': 'video/mp4',
  '.glb': 'model/gltf-binary',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif'
};

export async function media(req, res) {
  const route = routePath(req);
  if (route !== '/api/media' && !route.startsWith('/api/media/')) return false;
  try {
    // Загрузка: POST /api/media?name=video.mp4 (тело — сам файл)
    if (req.method === 'POST' && route === '/api/media') {
      const user = await currentUser(req);
      if (!user) throw fail(401, 'Войдите в аккаунт');
      if (!originOK(req)) throw fail(403, 'Недопустимый источник запроса');
      const name = (queryOf(req).get('name') || '').slice(0, 200);
      const ext = path.extname(name).toLowerCase();
      if (!TYPES[ext]) throw fail(400, 'Допустимые форматы: MP4, WebM, MOV, GLB, PNG, JPG, WEBP, GIF');
      if (Number(req.headers['content-length'] || 0) > LIMIT) throw fail(413, 'Файл больше 2 ГБ. Сожмите видео (например, в HandBrake) и загрузите снова.');
      await mkdir(DIR, {recursive: true});
      const file = randomBytes(16).toString('hex') + ext;
      const full = path.join(DIR, file);
      let size = 0;
      const counter = new Transform({
        transform(chunk, _enc, done) {
          size += chunk.length;
          size > LIMIT ? done(fail(413, 'Файл больше 2 ГБ. Сожмите видео (например, в HandBrake) и загрузите снова.')) : done(null, chunk);
        }
      });
      try { await pipeline(req, counter, createWriteStream(full,{flags:'wx'}));
        if(!size)throw fail(400,'Пустой файл.');
        await pool.query('INSERT INTO media_uploads(file_name,owner_id) VALUES($1,$2)',[file,user.id]);
      }
      catch (error) { await rm(full, {force: true}); throw error; }
      console.log(`Загружен файл: ${name} (${Math.round(size / 1048576)} МБ)`);
      send(res, 201, {url: `/api/media/${file}`, name, size});
      return true;
    }

    // Отдача: каждый запрос, включая HEAD и Range, проверяет права доступа.
    if (req.method === 'GET' || req.method === 'HEAD') {
      const user=await currentUser(req);
      if(!user)throw fail(401,'Войдите в аккаунт');
      const asset=canonicalMediaUrl(route);
      const bundled=isPrivateLessonAsset(asset)&&route.startsWith('/api/media/lesson/');
      const file=bundled?asset.slice(1):uploadName(route);
      if(!file||!TYPES[path.extname(file)])throw fail(404,'Файл не найден');
      if(!await canReadMedia(pool,user,asset))throw fail(404,'Файл не найден');
      const full=path.join(bundled?LESSON_DIR:DIR,file);
      let info;
      try { info = await stat(full); } catch { throw fail(404, 'Файл не найден'); }
      const type = TYPES[path.extname(file)];
      const headers = {'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options':'nosniff'};
      const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
      if (range && (range[1] || range[2])) { // видео должно перематываться — поддерживаем Range
        let start = range[1] ? Number(range[1]) : Math.max(info.size - Number(range[2]), 0);
        let end = range[1] && range[2] ? Number(range[2]) : info.size - 1;
        end = Math.min(end, info.size - 1);
        if (start > end || start >= info.size) { res.writeHead(416, {'Content-Range': `bytes */${info.size}`}); res.end(); return true; }
        res.writeHead(206, {...headers, 'Content-Range': `bytes ${start}-${end}/${info.size}`, 'Content-Length': end - start + 1});
        if (req.method === 'HEAD') { res.end(); return true; }
        const stream=createReadStream(full,{start,end});res.on('close',()=>stream.destroy());stream.on('error',()=>res.destroy());stream.pipe(res);
      } else {
        res.writeHead(200, {...headers, 'Content-Length': info.size});
        if (req.method === 'HEAD') { res.end(); return true; }
        const stream=createReadStream(full);res.on('close',()=>stream.destroy());stream.on('error',()=>res.destroy());stream.pipe(res);
      }
      return true;
    }
    throw fail(405, 'Метод не поддерживается');
  } catch (error) {
    sendError(res, error, 'Media');
  }
  return true;
}
