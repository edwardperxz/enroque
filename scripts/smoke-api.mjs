// Prueba de humo de la API REST autenticada (registro → sesión → endpoints → logout).
//   node scripts/smoke-api.mjs   (con el backend levantado en :3000 y la BD migrada)
const API = process.env.API_URL || 'http://localhost:3000/api';
let failures = 0;
const check = (name, ok, detail = '') => {
  console.log(ok ? `  ok   ${name}` : `  FALLA ${name} ${detail}`);
  if (!ok) failures++;
};

const jar = new Map();
let accessToken = null;
const cookieHeader = () => [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
const call = async (method, path, body) => {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Cookie: cookieHeader(),
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  for (const c of res.headers.getSetCookie?.() || []) {
    const [pair] = c.split(';');
    const i = pair.indexOf('=');
    jar.set(pair.slice(0, i), pair.slice(i + 1));
  }
  let data = null;
  try { data = await res.json(); } catch { /* respuesta sin JSON */ }
  const token = data?.accessToken ?? data?.data?.accessToken;
  if (token) accessToken = token;
  return { status: res.status, data };
};

const id = Date.now().toString(36);
const user = { username: `smoke_${id}`, email: `smoke_${id}@example.test`, password: 'Sm0ke-Test-Pass!' };

console.log('\nSalud');
check('GET /health', (await call('GET', '/health')).status === 200);
check('ruta API inexistente → 404 JSON', (await call('GET', '/no-existe')).status === 404);

console.log('\nAutenticación');
const reg = await call('POST', '/auth/register', user);
check('registro', reg.status === 201 || reg.status === 200, `(${reg.status} ${JSON.stringify(reg.data)?.slice(0, 160)})`);
check('registro duplicado rechazado', (await call('POST', '/auth/register', user)).status >= 400);
check('email inválido rechazado', (await call('POST', '/auth/register', { ...user, email: 'x' })).status === 400);
jar.clear();
accessToken = null;
check('sin sesión /auth/me → 401', (await call('GET', '/auth/me')).status === 401);
check('login con contraseña errónea → 401', (await call('POST', '/auth/login', { email: user.email, password: 'nope-nope-1' })).status === 401);
const login = await call('POST', '/auth/login', { email: user.email, password: user.password });
check('login', login.status === 200, `(${login.status})`);
const loginByUsername = await call('POST', '/auth/login', { identifier: user.username.toUpperCase(), password: user.password });
check('login con nombre de usuario', loginByUsername.status === 200, `(${loginByUsername.status})`);
const me = await call('GET', '/auth/me');
check('/auth/me devuelve el usuario', me.status === 200 && JSON.stringify(me.data).includes(user.username), `(${me.status})`);

console.log('\nEndpoints autenticados');
for (const [path, label] of [
  ['/users/me', 'perfil'],
  ['/users/me/history', 'historial'],
  ['/users/rankings', 'rankings'],
  ['/users/online', 'usuarios online'],
  ['/friends', 'amigos'],
  ['/friends/requests', 'solicitudes'],
  ['/friends/settings', 'ajustes de amistad'],
  ['/notifications', 'notificaciones'],
  ['/achievements/me/achievements', 'logros (ruta montada)'],
  ['/tournaments', 'torneos'],
  ['/matchmaking/status', 'estado matchmaking'],
  ['/rooms/available', 'salas disponibles'],
]) {
  const r = await call('GET', path);
  check(`GET ${path} (${label})`, r.status === 200, `(${r.status} ${JSON.stringify(r.data)?.slice(0, 120)})`);
}

const upd = await call('PUT', '/friends/settings', { allowFriendRequests: false });
check('PUT /friends/settings', upd.status === 200, `(${upd.status})`);

console.log('\nSalas');
const room = await call('POST', '/rooms/create', { playerName: user.username });
check('crear sala', room.status === 200 || room.status === 201, `(${room.status})`);
if (room.data?.roomCode) {
  check('consultar sala por código', (await call('GET', `/rooms/${room.data.roomCode}`)).status === 200);
}

console.log('\nRenovación de sesión');
{
  const saved = accessToken;
  accessToken = null;
  const r = await call('POST', '/auth/refresh');
  check('refresh con cookie devuelve nuevo access token', r.status === 200 && !!accessToken, `(${r.status})`);
  if (!accessToken) accessToken = saved;
}

console.log('\nCierre de sesión');
check('logout', (await call('POST', '/auth/logout')).status === 200);
jar.clear();
accessToken = null;
check('tras logout /users/me → 401', (await call('GET', '/users/me')).status === 401);

console.log(failures === 0 ? '\nTodo correcto.\n' : `\n${failures} comprobaciones fallidas.\n`);
if (failures > 0) process.exit(1);
