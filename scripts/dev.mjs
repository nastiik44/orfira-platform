// Запускает API и Vite одной командой. Работает одинаково на Windows, macOS и Linux.
import {spawn} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const vite = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
const api = spawn(process.execPath, [path.join(root, 'server', 'index.mjs')], {stdio: 'inherit', cwd: root});
// npm run dev:lan — сайт виден другим устройствам в той же сети (адрес «Network» покажет Vite).
const lan = process.argv.includes('--lan');
const web = spawn(process.execPath, [vite, '--host', lan ? '0.0.0.0' : '127.0.0.1', ...(lan ? [] : ['--open'])], {stdio: 'inherit', cwd: root});

const stop = (code = 0) => { api.kill(); web.kill(); process.exit(code); };
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));
// Если API не стартовал (например, нет подключения к БД) — останавливаем и сайт, чтобы не путать.
api.on('exit', code => { if (code) stop(code); });
web.on('exit', code => stop(code || 0));
