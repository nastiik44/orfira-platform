// Общий слой работы с сервером (все данные кабинетов хранятся в PostgreSQL).
export async function api(url, {method = 'GET', body} = {}) {
  let response;
  try {
    response = await fetch(url, {
      method,
      headers: body === undefined ? undefined : {'Content-Type': 'application/json'},
      body: body === undefined ? undefined : JSON.stringify(body)
    });
  } catch {
    throw new Error('Сервер недоступен. Проверьте, что запущен npm run dev:all.');
  }
  let data = {};
  try { data = await response.json(); } catch { /* пустой ответ */ }
  if (!response.ok) {
    // Сессия закончилась — приложение вернёт пользователя на страницу входа.
    if (response.status === 401 && (!url.startsWith('/api/auth/') || url === '/api/auth/profile')) window.dispatchEvent(new Event('orfira-unauthorized'));
    throw Object.assign(new Error(data.error || 'Ошибка сервера'), {status: response.status});
  }
  return data;
}

// Загрузка файла (видео, GLB, фото) на сервер. Возвращает {url, name, size}.
export const MAX_UPLOAD = 2 * 1024 * 1024 * 1024; // 2 ГБ, как на сервере

export async function uploadFile(file) {
  if (file.size > MAX_UPLOAD) throw new Error(`Файл слишком большой (${Math.round(file.size / 1048576)} МБ). Максимум 2 ГБ — сожмите видео и загрузите снова.`);
  let response;
  try {
    response = await fetch('/api/media?name=' + encodeURIComponent(file.name), {method: 'POST', headers: {'Content-Type': 'application/octet-stream'}, body: file});
  } catch {
    throw new Error('Соединение оборвалось во время загрузки. Проверьте, что в окне терминала сервер не остановился, и попробуйте файл меньшего размера.');
  }
  let data = {};
  try { data = await response.json(); } catch { /* ignore */ }
  if (!response.ok) throw new Error(data.error || 'Не удалось загрузить файл');
  return data;
}

// Длительность видеофайла в формате ММ:СС (читается из самого файла в браузере).
export function readDuration(file) {
  return new Promise(resolve => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    const done = value => { URL.revokeObjectURL(url); resolve(value); };
    video.preload = 'metadata';
    video.onloadedmetadata = () => {
      const s = Math.round(video.duration || 0);
      done(Number.isFinite(video.duration) && s > 0 ? `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : '');
    };
    video.onerror = () => done('');
    video.src = url;
  });
}

// crypto.randomUUID работает не везде (например, на http-адресах не из localhost).
export const uid = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36));

// Дата 'ГГГГ-ММ-ДД' <-> 'ДД.ММ.ГГГГ'. todayISO — сегодняшняя дата в часовом поясе устройства.
export const fmtDate = iso => (/^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? iso.split('-').reverse().join('.') : '');
export const todayISO = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
export const nameOf = email => String(email || '').split('@')[0];
export const dateRu = value => (value ? new Date(value).toLocaleDateString('ru-RU') : '');
