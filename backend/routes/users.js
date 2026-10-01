const express = require('express');
const bcrypt = require('bcrypt');

function userRoutes(db) {
  const router = express.Router();

  // GET /api/users
  router.get('/', async (req, res) => {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(req.query.pageSize) || 10));
    const offset = (page - 1) * pageSize;

    const [countRows] = await db.execute('SELECT COUNT(*) as count FROM users');
    const [users] = await db.execute(`
      SELECT u.id, u.email, u.first_name, u.last_name, u.phone, u.avatar, u.is_active, u.status, u.role_id, u.created, u.modified, r.name AS role_name
      FROM users u
      LEFT JOIN roles r ON r.id = u.role_id
      ORDER BY u.id DESC
      LIMIT ${Number(pageSize)} OFFSET ${Number(offset)}
    `);

    const total = Number(countRows?.[0]?.count || 0);
    const mapped = users.map((u) => ({
      id: u.id,
      name: [u.first_name, u.last_name].filter(Boolean).join(' ').trim(),
      email: u.email,
      role: u.role_name || 'Usuario',
      active: !!u.is_active,
      created_at: u.created,
      first_name: u.first_name,
      last_name: u.last_name,
      phone: u.phone,
      avatar: u.avatar,
      status: u.status,
      role_id: u.role_id,
    }));

    return res.json({
      success: true,
      data: mapped,
      total,
      page,
      pageSize,
    });
  });

  // GET /api/users/:id
  router.get('/:id', async (req, res) => {
    const [rows] = await db.execute(`
      SELECT u.id, u.email, u.first_name, u.last_name, u.phone, u.avatar, u.is_active, u.status, u.role_id, u.created, u.modified, r.name AS role_name
      FROM users u
      LEFT JOIN roles r ON r.id = u.role_id
      WHERE u.id = ?
    `, [req.params.id]);
    const user = rows[0];
    if (!user) {
      return res.status(404).json({ success: false, message: 'Usuario no encontrado.' });
    }
    return res.json({
      success: true,
      data: {
        id: user.id,
        name: [user.first_name, user.last_name].filter(Boolean).join(' ').trim(),
        email: user.email,
        role: user.role_name || 'Usuario',
        active: !!user.is_active,
        created_at: user.created,
        first_name: user.first_name,
        last_name: user.last_name,
        phone: user.phone,
        avatar: user.avatar,
        status: user.status,
        role_id: user.role_id,
      },
    });
  });

  // POST /api/users
  router.post('/', async (req, res) => {
    const { name, email, password, role_id, active } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ success: false, message: 'Nombre, email y contraseña son requeridos.' });
    }

    const [existingRows] = await db.execute('SELECT id FROM users WHERE email = ?', [email]);
    if (existingRows.length > 0) {
      return res.status(409).json({ success: false, message: 'El email ya está registrado.' });
    }

    const hash = bcrypt.hashSync(password, 10);
    const [result] = await db.execute(
      `INSERT INTO users (password, email, first_name, last_name, phone, avatar, facebook, twitter, is_active, is_superadmin, status, role_id, created, modified, last_login)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW(), NULL)`,
      [hash, email, name || '', '', '', '', '', '', active !== undefined ? (active ? 1 : 0) : 1, 0, active !== undefined ? (active ? 1 : 0) : 1, role_id || 1],
    );

    const [rows] = await db.execute('SELECT id, email, first_name, last_name, phone, avatar, is_active, status, role_id, created FROM users WHERE id = ?', [result.insertId]);
    const user = rows[0];

    return res.status(201).json({ success: true, message: 'Usuario creado.', data: user });
  });

  // PUT /api/users/:id
  router.put('/:id', async (req, res) => {
    const [existingRows] = await db.execute('SELECT * FROM users WHERE id = ?', [req.params.id]);
    const existing = existingRows[0];
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Usuario no encontrado.' });
    }

    const { name, email, password, role_id, active } = req.body;

    if (email && email !== existing.email) {
      const [dupRows] = await db.execute('SELECT id FROM users WHERE email = ? AND id != ?', [email, req.params.id]);
      if (dupRows.length > 0) {
        return res.status(409).json({ success: false, message: 'El email ya está registrado.' });
      }
    }

    const updates = {
      first_name: name || existing.first_name,
      email: email || existing.email,
      password: password ? bcrypt.hashSync(password, 10) : existing.password,
      role_id: role_id || existing.role_id,
      active: active !== undefined ? (active ? 1 : 0) : existing.is_active,
    };

    await db.execute(
      'UPDATE users SET first_name = ?, email = ?, password = ?, role_id = ?, is_active = ?, status = ?, modified = NOW() WHERE id = ?',
      [updates.first_name, updates.email, updates.password, updates.role_id, updates.active, updates.active, req.params.id],
    );

    const [rows] = await db.execute('SELECT id, email, first_name, last_name, phone, avatar, is_active, status, role_id, created FROM users WHERE id = ?', [req.params.id]);
    const user = rows[0];

    return res.json({ success: true, message: 'Usuario actualizado.', data: user });
  });

  // DELETE /api/users/:id
  router.delete('/:id', async (req, res) => {
    const [existingRows] = await db.execute('SELECT id FROM users WHERE id = ?', [req.params.id]);
    if (existingRows.length === 0) {
      return res.status(404).json({ success: false, message: 'Usuario no encontrado.' });
    }

    await db.execute('DELETE FROM users WHERE id = ?', [req.params.id]);
    return res.json({ success: true, message: 'Usuario eliminado.' });
  });

  return router;
}

module.exports = { userRoutes };
