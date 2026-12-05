import {passwordsMatch} from './registration.mjs';
import {randomBytes, scrypt as scryptCallback, timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
import {pool, tx, initDatabase, closeDatabase} from './db.mjs';
import {sha256, fail, send, sendError, routePath, tokenOf, originOK, readJSON, currentUser} from './http.mjs';

export {pool, initDatabase, closeDatabase};
const scrypt = promisify(scryptCallback);

const emailOf = value => (typeof value === 'string' ? value.trim().toLowerCase() : '');
const validEmail = value => value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const validPassword = value => typeof value === 'string' && value.length >= 8 && value.length <= 128;
const sessionCookie = (token, maxAge) =>
  `orfira_session=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`;

// Для несуществующего email считаем «пустой» хеш, чтобы время ответа не выдавало, есть ли аккаунт.
const DUMMY_SALT = '00000000000000000000000000000000';
const DUMMY_HASH = '00'.repeat(64);

export async function createUser(email, password, role = 'student', mustChangePassword = false) {
  email = emailOf(email);
  if (!validEmail(email) || !validPassword(password)) throw fail(400, 'Укажите корректную почту и пароль от 8 до 128 символов.');
  if (!['teacher', 'student'].includes(role)) throw fail(400, 'Недопустимая роль.');
  const salt = randomBytes(16).toString('hex');
  const digest = (await scrypt(password, salt, 64)).toString('hex');
  try {
    const {rows} = await pool.query('INSERT INTO users(email, password_hash, role, must_change_password) VALUES($1, $2, $3, $4) RETURNING id, email, role, must_change_password AS "mustChangePassword"', [email, `${salt}:${digest}`, role, role==='teacher'&&mustChangePassword]);
    return rows[0];
  } catch (error) {
    if (error.code === '23505') throw fail(409, 'Аккаунт с такой почтой уже существует.');
    throw error;
  }
}

async function startSession(req, res, user) {
  const old = tokenOf(req);
  if (old) await pool.query('DELETE FROM sessions WHERE token_hash = $1', [sha256(old)]);
  const token = randomBytes(32).toString('hex');
  await pool.query("INSERT INTO sessions(token_hash, user_id, expires_at) VALUES($1, $2, NOW() + INTERVAL '1 day')", [sha256(token), user.id]);
  res.setHeader('Set-Cookie', sessionCookie(token, 86400));
}

// Ограничение числа попыток входа с одного адреса (15 в минуту).
const attempts = new Map();
function tooManyAttempts(req) {
  const key = req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  let entry = attempts.get(key);
  if (!entry || entry.until <= now) { entry = {count: 0, until: now + 60000}; attempts.set(key, entry); }
  if (attempts.size > 10000) for (const [ip, value] of attempts) if (value.until <= now) attempts.delete(ip);
  return ++entry.count > 15;
}

export async function auth(req, res) {
  const route = routePath(req);
  if (!route.startsWith('/api/auth/')) return false;
  try {
    if (req.method === 'GET' && route === '/api/auth/me') {
      const token = tokenOf(req);
      const {rows} = token
        ? await pool.query('SELECT u.id, u.email, u.role, u.first_name AS "firstName", u.last_name AS "lastName", u.avatar_data AS avatar, u.must_change_password AS "mustChangePassword" FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = $1 AND s.expires_at > NOW()', [sha256(token)])
        : {rows: []};
      send(res, rows.length ? 200 : 401, {user: rows[0] || null});
      return true;
    }
    if (req.method === 'PUT' && route === '/api/auth/password') {
      if (!originOK(req)) throw fail(403, 'Недопустимый источник запроса.');
      if (tooManyAttempts(req)) throw fail(429,'Слишком много попыток. Повторите через минуту.');
      const token=tokenOf(req);
      const data=await readJSON(req,8192);
      if(!token) throw fail(401,'Войдите в аккаунт');
      if(!validPassword(data.currentPassword)||!validPassword(data.newPassword)) throw fail(400,'Пароль должен содержать от 8 до 128 символов.');
      if(data.currentPassword===data.newPassword) throw fail(400,'Новый пароль должен отличаться от текущего.');
      const user=await tx(async client=>{
        const {rows}=await client.query('SELECT u.id,u.email,u.role,u.password_hash,u.first_name AS "firstName",u.last_name AS "lastName",u.avatar_data AS avatar FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>NOW() FOR UPDATE OF u',[sha256(token)]);
        const record=rows[0];if(!record)throw fail(401,'Войдите в аккаунт');
        const [salt,digest]=record.password_hash.split(':');
        const actual=await scrypt(data.currentPassword,salt,64), expected=Buffer.from(digest,'hex');
        if(expected.length!==64||!timingSafeEqual(actual,expected))throw fail(400,'Текущий пароль неверен.');
        const newSalt=randomBytes(16).toString('hex'), newHash=(await scrypt(data.newPassword,newSalt,64)).toString('hex');
        await client.query('UPDATE users SET password_hash=$2,must_change_password=FALSE WHERE id=$1',[record.id,`${newSalt}:${newHash}`]);
        await client.query('DELETE FROM sessions WHERE user_id=$1',[record.id]);
        const newToken=randomBytes(32).toString('hex');
        await client.query("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,NOW()+INTERVAL '1 day')",[sha256(newToken),record.id]);
        const {password_hash,...safe}=record;return {safe:{...safe,mustChangePassword:false},newToken};
      });
      res.setHeader('Set-Cookie',sessionCookie(user.newToken,86400));send(res,200,{user:user.safe});return true;
    }
    if (req.method === 'PUT' && route === '/api/auth/profile') {
      if (!originOK(req)) throw fail(403, 'Недопустимый источник запроса.');
      const actor = await currentUser(req);
      if (!actor) throw fail(401, 'Войдите в аккаунт');
      const data = await readJSON(req, 180000);
      const name = v => typeof v === 'string' ? v.trim() : '';
      const firstName = name(data.firstName), lastName = name(data.lastName);
      if (![firstName,lastName].every(v => v.length >= 1 && v.length <= 80 && /^[\p{L}\p{M} .’'\-]+$/u.test(v) && /\p{L}/u.test(v))) throw fail(400, 'Укажите имя и фамилию (до 80 символов, буквы, пробелы, дефис).');
      const avatar = data.avatar;
      if (typeof avatar !== 'string' || avatar.length > 150000 || (avatar && !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(avatar))) throw fail(400, 'Некорректная фотография.');
      const {rows} = await pool.query('UPDATE users SET first_name=$2,last_name=$3,avatar_data=$4 WHERE id=$1 RETURNING id,email,role,first_name AS "firstName",last_name AS "lastName",avatar_data AS avatar', [actor.id,firstName,lastName,avatar]);
      send(res,200,{user:rows[0]}); return true;
    }
    if (req.method !== 'POST') throw fail(405, 'Метод не поддерживается.');
    if (!originOK(req)) throw fail(403, 'Недопустимый источник запроса.');

    if (route === '/api/auth/logout') {
      const token = tokenOf(req);
      if (token) await pool.query('DELETE FROM sessions WHERE token_hash = $1', [sha256(token)]);
      res.setHeader('Set-Cookie', sessionCookie('', 0));
      send(res, 200, {ok: true});
      return true;
    }
    if (!['/api/auth/login', '/api/auth/register'].includes(route)) throw fail(404, 'Не найдено.');
    if (tooManyAttempts(req)) throw fail(429, 'Слишком много попыток. Повторите через минуту.');

    const data = await readJSON(req, 8192);
    let user;
    if (route === '/api/auth/register') {
      // Самостоятельно регистрируются только студенты — роль задаёт сервер, а не форма.
      if(data.role&&data.role!=='student')throw fail(403,'Учётную запись преподавателя создаёт администратор.');
      if(!passwordsMatch(data.password,data.repeatPassword)) throw fail(400, 'Пароли не совпадают.');
      user = await createUser(data.email, data.password, 'student');
    } else {
      const email = emailOf(data.email);
      const {rows} = validEmail(email) ? await pool.query('SELECT id, email, role, password_hash, first_name AS "firstName", last_name AS "lastName", avatar_data AS avatar, must_change_password AS "mustChangePassword" FROM users WHERE email = $1', [email]) : {rows: []};
      const record = rows[0];
      const [salt, digest] = record?.password_hash?.split(':') || [DUMMY_SALT, DUMMY_HASH];
      const candidate = typeof data.password === 'string' && data.password.length <= 128 ? data.password : '';
      const computed = await scrypt(candidate, salt, 64);
      const expected = Buffer.from(digest, 'hex');
      const valid = expected.length === 64 && timingSafeEqual(computed, expected);
      if (!record || !valid) throw fail(401, 'Неверная почта или пароль.');
      if (['teacher', 'student'].includes(data.role) && data.role !== record.role) {
        throw fail(403, record.role === 'teacher' ? 'Это аккаунт преподавателя — выберите вкладку «Преподаватель».' : 'Это аккаунт ученика — выберите вкладку «Ученик».');
      }
      user = {id: record.id, email: record.email, role: record.role, firstName:record.firstName,lastName:record.lastName,avatar:record.avatar,mustChangePassword:record.mustChangePassword};
    }
    await startSession(req, res, user);
    send(res, 200, {user});
  } catch (error) {
    sendError(res, error, 'Auth');
  }
  return true;
}
