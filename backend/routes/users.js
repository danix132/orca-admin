const express = require('express');
const bcrypt = require('bcrypt');

const MODULE_ALIASES = {
  usuarios: { module: 'accounts', submodule: 'accounts' },
  clientes: { module: 'customers' },
  servicios: { module: 'services' },
  contratos: { module: 'contracts' },
  pagos: { module: 'payments' },
  reportes: { module: 'reports' },
  antenas: { module: 'antennas', submodule: 'antennas' },
  sectoriales: { module: 'antennas', submodule: 'sectorials' },
};

async function saveUserPermissions(db, userId, permissions) {
  await db.execute('DELETE FROM users_modules_actions WHERE user_id = ?', [userId]);
  await db.execute('DELETE FROM users_modules_permissions WHERE user_id = ?', [userId]);
  if (!Array.isArray(permissions) || permissions.length === 0) return;

  const [modules] = await db.execute('SELECT id, module, app_label FROM modules_items');
  const moduleIds = new Map(modules.map((item) => [item.module || item.app_label, item.id]));
  const [submodules] = await db.execute('SELECT id, module, item_id FROM modules_subitems');
  for (const permission of permissions) {
    const alias = MODULE_ALIASES[permission.modulo];
    const moduleId = moduleIds.get(alias?.module);
    if (!moduleId) continue;
    const submoduleId = alias.submodule
      ? submodules.find((item) => item.module === alias.submodule && Number(item.item_id) === Number(moduleId))?.id ?? null
      : null;
    await db.execute(
      'INSERT INTO users_modules_permissions (status, menu_item_id, menu_subitems_id, user_id) VALUES (?, ?, ?, ?)',
      [permission.ver ? 1 : 0, moduleId, submoduleId, userId],
    );
    await db.execute(
      'INSERT INTO users_modules_actions (can_add, can_edit, can_delete, menu_item_id, menu_subitem_id, user_id) VALUES (?, ?, ?, ?, ?, ?)',
      [permission.crear ? 1 : 0, permission.editar ? 1 : 0, permission.eliminar ? 1 : 0, moduleId, submoduleId, userId],
    );
  }
}

async function getUserPermissions(db, userIds) {
  if (userIds.length === 0) return new Map();
  const placeholders = userIds.map(() => '?').join(', ');
  const [rows] = await db.execute(
    `SELECT p.user_id, COALESCE(NULLIF(s.module, ''), NULLIF(m.module, ''), m.app_label) AS module, p.status, a.can_add, a.can_edit, a.can_delete
     FROM users_modules_permissions p
     JOIN modules_items m ON m.id = p.menu_item_id
     LEFT JOIN modules_subitems s ON s.id = p.menu_subitems_id
     LEFT JOIN users_modules_actions a ON a.user_id = p.user_id AND a.menu_item_id = p.menu_item_id AND a.menu_subitem_id <=> p.menu_subitems_id
     WHERE p.user_id IN (${placeholders})`,
    userIds,
  );
  const names = { accounts: 'usuarios', customers: 'clientes', services: 'servicios', contracts: 'contratos', payments: 'pagos', reports: 'reportes', antennas: 'antenas', sectorials: 'sectoriales' };
  const permissionsByUser = new Map();
  for (const row of rows) {
    const modulo = names[row.module];
    if (!modulo) continue;
    const permissions = permissionsByUser.get(Number(row.user_id)) || [];
    // Los datos importados repiten filas por módulo; se unifican para mostrar una sola entrada.
    const existing = permissions.find((item) => item.modulo === modulo);
    if (existing) {
      existing.ver = existing.ver || !!row.status;
      existing.crear = existing.crear || !!row.can_add;
      existing.editar = existing.editar || !!row.can_edit;
      existing.eliminar = existing.eliminar || !!row.can_delete;
    } else {
      permissions.push({
        modulo,
        ver: !!row.status,
        crear: !!row.can_add,
        editar: !!row.can_edit,
        eliminar: !!row.can_delete,
      });
    }
    permissionsByUser.set(Number(row.user_id), permissions);
  }
  return permissionsByUser;
}

async function resolveRoleId(db, roleId, roleName) {
  if (roleId) return Number(roleId);
  const normalizedName = roleName === 'Admin' ? 'Administrador' : roleName;
  if (!normalizedName) return 1;
  const [rows] = await db.execute('SELECT id FROM roles WHERE name = ? LIMIT 1', [normalizedName]);
  return rows[0]?.id ?? null;
}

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
    const permissionsByUser = await getUserPermissions(db, users.map((user) => Number(user.id)));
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
      permissions: permissionsByUser.get(Number(u.id)) || [],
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
        permissions: (await getUserPermissions(db, [Number(user.id)])).get(Number(user.id)) || [],
      },
    });
  });

  // POST /api/users
  router.post('/', async (req, res) => {
    const { name, first_name, last_name, email, password, role_id, role, active, phone, avatar, permisos } = req.body;

    if (!(first_name || name) || !email || !password) {
      return res.status(400).json({ success: false, message: 'Nombre, email y contraseña son requeridos.' });
    }

    const [existingRows] = await db.execute('SELECT id FROM users WHERE email = ?', [email]);
    if (existingRows.length > 0) {
      return res.status(409).json({ success: false, message: 'El email ya está registrado.' });
    }

    const resolvedRoleId = await resolveRoleId(db, role_id, role);
    if (!resolvedRoleId) {
      return res.status(400).json({ success: false, message: 'El rol seleccionado no existe en la base de datos.' });
    }
    const hash = bcrypt.hashSync(password, 10);
    const [result] = await db.execute(
      `INSERT INTO users (password, email, first_name, last_name, phone, avatar, facebook, twitter, is_active, is_superuser, is_superadmin, status, role_id, created, modified, last_login)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW(), NULL)`,
      [hash, email, first_name ?? name ?? '', last_name || '', phone || '', avatar || '', '', '', active !== undefined ? (active ? 1 : 0) : 1, 0, 0, active !== undefined ? (active ? 1 : 0) : 1, resolvedRoleId],
    );
    await saveUserPermissions(db, result.insertId, permisos);
    const savedPermissions = (await getUserPermissions(db, [Number(result.insertId)])).get(Number(result.insertId)) || [];

    const [rows] = await db.execute('SELECT u.id, u.email, u.first_name, u.last_name, u.phone, u.avatar, u.is_active, u.status, u.role_id, u.created, r.name AS role_name FROM users u LEFT JOIN roles r ON r.id = u.role_id WHERE u.id = ?', [result.insertId]);
    const user = rows[0];

    return res.status(201).json({ success: true, message: 'Usuario creado.', data: { ...user, name: [user.first_name, user.last_name].filter(Boolean).join(' ').trim(), role: user.role_name, active: !!user.is_active, permissions: savedPermissions } });
  });

  // PUT /api/users/:id
  router.put('/:id', async (req, res) => {
    const [existingRows] = await db.execute('SELECT * FROM users WHERE id = ?', [req.params.id]);
    const existing = existingRows[0];
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Usuario no encontrado.' });
    }

    const { name, first_name, last_name, email, password, role_id, role, active, phone, avatar, permisos } = req.body;

    if (email && email !== existing.email) {
      const [dupRows] = await db.execute('SELECT id FROM users WHERE email = ? AND id != ?', [email, req.params.id]);
      if (dupRows.length > 0) {
        return res.status(409).json({ success: false, message: 'El email ya está registrado.' });
      }
    }

    const resolvedRoleId = await resolveRoleId(db, role_id, role);
    if (!resolvedRoleId) {
      return res.status(400).json({ success: false, message: 'El rol seleccionado no existe en la base de datos.' });
    }
    const updates = {
      first_name: first_name ?? name ?? existing.first_name,
      last_name: last_name ?? existing.last_name,
      email: email || existing.email,
      password: password ? bcrypt.hashSync(password, 10) : existing.password,
      phone: phone ?? existing.phone,
      avatar: avatar ?? existing.avatar,
      role_id: resolvedRoleId || existing.role_id,
      active: active !== undefined ? (active ? 1 : 0) : existing.is_active,
    };

    await db.execute(
      'UPDATE users SET first_name = ?, last_name = ?, email = ?, password = ?, phone = ?, avatar = ?, role_id = ?, is_active = ?, status = ?, modified = NOW() WHERE id = ?',
      [updates.first_name, updates.last_name, updates.email, updates.password, updates.phone, updates.avatar, updates.role_id, updates.active, updates.active, req.params.id],
    );
    if (Array.isArray(permisos)) await saveUserPermissions(db, req.params.id, permisos);
    const savedPermissions = (await getUserPermissions(db, [Number(req.params.id)])).get(Number(req.params.id)) || [];

    const [rows] = await db.execute('SELECT u.id, u.email, u.first_name, u.last_name, u.phone, u.avatar, u.is_active, u.status, u.role_id, u.created, r.name AS role_name FROM users u LEFT JOIN roles r ON r.id = u.role_id WHERE u.id = ?', [req.params.id]);
    const user = rows[0];

    return res.json({ success: true, message: 'Usuario actualizado.', data: { ...user, name: [user.first_name, user.last_name].filter(Boolean).join(' ').trim(), role: user.role_name, active: !!user.is_active, permissions: savedPermissions } });
  });

  // DELETE /api/users/:id
  router.delete('/:id', async (req, res) => {
    const [existingRows] = await db.execute('SELECT id FROM users WHERE id = ?', [req.params.id]);
    if (existingRows.length === 0) {
      return res.status(404).json({ success: false, message: 'Usuario no encontrado.' });
    }

    await db.execute('DELETE FROM users_requests WHERE user_id = ?', [req.params.id]);
    await db.execute('DELETE FROM users_modules_actions WHERE user_id = ?', [req.params.id]);
    await db.execute('DELETE FROM users_modules_permissions WHERE user_id = ?', [req.params.id]);
    await db.execute('DELETE FROM users_groups WHERE user_id = ?', [req.params.id]);
    await db.execute('DELETE FROM users_user_permissions WHERE user_id = ?', [req.params.id]);
    await db.execute('DELETE FROM roles_user WHERE user_id = ?', [req.params.id]);
    await db.execute('DELETE FROM user_sessions_session WHERE user_id = ?', [req.params.id]);
    await db.execute('DELETE FROM users WHERE id = ?', [req.params.id]);
    return res.json({ success: true, message: 'Usuario eliminado.' });
  });

  return router;
}

module.exports = { userRoutes };
