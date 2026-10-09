const assert = require('node:assert/strict');
const test = require('node:test');
const { userRoutes } = require('../routes/users');

function response() {
  return {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test('deleting a user removes database sessions before deleting the user', async () => {
  const queries = [];
  const db = {
    async execute(sql, params) {
      queries.push({ sql, params });
      if (sql.startsWith('SELECT id FROM users')) return [[{ id: 42 }], []];
      return [{ affectedRows: 1 }, []];
    },
  };
  const router = userRoutes(db);
  const deleteRoute = router.stack.find((layer) => layer.route?.path === '/:id' && layer.route.methods.delete);
  const res = response();

  await deleteRoute.route.stack[0].handle({ params: { id: '42' } }, res);

  const sessionDelete = queries.findIndex(({ sql }) => sql.includes('DELETE FROM user_sessions_session'));
  const userDelete = queries.findIndex(({ sql }) => sql === 'DELETE FROM users WHERE id = ?');
  assert.ok(sessionDelete >= 0);
  assert.ok(userDelete > sessionDelete);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, { success: true, message: 'Usuario eliminado.' });
});
