const assert = require('node:assert/strict');
const test = require('node:test');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET ||= 'test-secret-for-auth-routes';
const { authRoutes, JWT_SECRET } = require('../routes/auth');

const router = authRoutes();
const refreshHandler = router.stack.find(
  layer => layer.route?.path === '/refresh' && layer.route.methods.post
).route.stack[0].handle;
const logoutHandler = router.stack.find(
  layer => layer.route?.path === '/logout' && layer.route.methods.post
).route.stack[0].handle;

function response() {
  return {
    statusCode: 200,
    cookies: {},
    status(code) { this.statusCode = code; return this; },
    cookie(name, value, options) { this.cookies[name] = { value, options }; return this; },
    clearCookie(name, options) { this.clearedCookies = { ...this.clearedCookies, [name]: options }; return this; },
    json(body) { this.body = body; return this; },
  };
}

test('refresh rotates an access token and keeps the refresh cookie HttpOnly', async () => {
  const user = { id: 21, email: 'test@example.com', first_name: 'Test', last_name: 'User', is_active: 1, role_id: 3 };
  const queries = [];
  const db = {
    async execute(sql, params) {
      queries.push({ sql, params });
      if (sql.startsWith('SELECT id, email, first_name')) return [[user], []];
      if (sql.startsWith('SELECT id, name, description')) return [[{ id: 3, name: 'Administrador' }], []];
      assert.fail(`Unexpected auth query: ${sql}`);
    },
  };
  const refreshToken = jwt.sign({ id: user.id, email: user.email, role: 'Administrador', type: 'refresh' }, JWT_SECRET, { expiresIn: '30d' });
  const req = { headers: { cookie: `orca_refresh=${refreshToken}` }, secure: true, app: { locals: { db } } };
  const res = response();

  await refreshHandler(req, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.user.email, user.email);
  assert.equal(jwt.verify(res.body.data.token, JWT_SECRET).id, user.id);
  assert.equal(res.cookies.orca_session.options.maxAge, 8 * 60 * 60 * 1000);
  assert.equal(res.cookies.orca_refresh.options.maxAge, 30 * 24 * 60 * 60 * 1000);
  assert.equal(res.cookies.orca_refresh.options.httpOnly, true);
  assert.equal(queries.length, 2);
});

test('refresh rejects an expired refresh cookie without querying users', async () => {
  let queryCount = 0;
  const db = { async execute() { queryCount += 1; return [[], []]; } };
  const refreshToken = jwt.sign({ id: 21, type: 'refresh' }, JWT_SECRET, { expiresIn: -1 });
  const req = { headers: { cookie: `orca_refresh=${refreshToken}` }, app: { locals: { db } } };
  const res = response();

  await refreshHandler(req, res);

  assert.equal(res.statusCode, 401);
  assert.equal(queryCount, 0);
});

test('logout clears both access and refresh cookies', () => {
  const res = response();

  logoutHandler({ secure: true }, res);

  assert.deepEqual(Object.keys(res.clearedCookies).sort(), ['orca_refresh', 'orca_session']);
});