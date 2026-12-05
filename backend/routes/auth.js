const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  throw new Error('JWT_SECRET debe configurarse en las variables de entorno.');
}
const TOKEN_EXPIRY = '8h';
const REFRESH_TOKEN_EXPIRY = '30d';
const TOKEN_COOKIE = 'orca_session';
const REFRESH_COOKIE = 'orca_refresh';
const ACCESS_COOKIE_MAX_AGE = 8 * 60 * 60 * 1000;
const REFRESH_COOKIE_MAX_AGE = 30 * 24 * 60 * 60 * 1000;

function sessionCookieOptions(req, maxAge) {
  return {
    httpOnly: true,
    secure: req.secure,
    sameSite: 'lax',
    path: '/',
    maxAge,
  };
}

function buildAuthUser(user, role) {
  return {
    id: user.id,
    nombre: user.name || user.first_name || '',
    apellidos: user.last_name || '',
    email: user.email,
    rol: role ? role.name : 'Usuario',
    permisos: [],
    token: jwt.sign({ id: user.id, email: user.email, role: role ? role.name : 'Usuario' }, JWT_SECRET, { expiresIn: TOKEN_EXPIRY }),
  };
}

function buildRefreshToken(user) {
  return jwt.sign({ id: user.id, email: user.email, role: user.rol, type: 'refresh' }, JWT_SECRET, { expiresIn: REFRESH_TOKEN_EXPIRY });
}

function setSessionCookies(req, res, user) {
  res.cookie(TOKEN_COOKIE, user.token, sessionCookieOptions(req, ACCESS_COOKIE_MAX_AGE));
  res.cookie(REFRESH_COOKIE, buildRefreshToken(user), sessionCookieOptions(req, REFRESH_COOKIE_MAX_AGE));
}

function getCookie(req, name) {
  return String(req.headers.cookie || '')
    .split(';')
    .map(cookie => cookie.trim())
    .find(cookie => cookie.startsWith(`${name}=`))
    ?.slice(name.length + 1);
}

function verifyDjangoPbkdf2(storedHash, plainPassword) {
  // Formato esperado: pbkdf2_sha256$150000$salt$base64hash
  const parts = String(storedHash || '').split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2_sha256') return false;

  const iterations = Number(parts[1]);
  const salt = parts[2];
  const expectedB64 = parts[3];
  if (!Number.isFinite(iterations) || iterations <= 0 || !salt || !expectedB64) return false;

  const expected = Buffer.from(expectedB64, 'base64');
  const derived = crypto.pbkdf2Sync(String(plainPassword || ''), salt, iterations, expected.length, 'sha256');
  if (expected.length !== derived.length) return false;
  return crypto.timingSafeEqual(expected, derived);
}

function verifyPassword(storedHash, plainPassword) {
  const value = String(storedHash || '');
  if (value.startsWith('pbkdf2_sha256$')) {
    return verifyDjangoPbkdf2(value, plainPassword);
  }
  // Compatibilidad con usuarios creados por el backend demo (bcrypt).
  return bcrypt.compareSync(String(plainPassword || ''), value);
}

async function loadRolesMap(db) {
  const [roles] = await db.execute('SELECT id, name, description, is_group, status FROM roles');
  return new Map(roles.map((role) => [Number(role.id), role]));
}

function authRoutes() {
  const router = express.Router();

  // POST /api/auth/login
  router.post('/login', async (req, res) => {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ success: false, message: 'Email y contraseña son requeridos.' });
    }

    try {
      const [users] = await req.app.locals.db.execute('SELECT id, password, email, first_name, last_name, is_active, role_id FROM users WHERE email = ?', [email]);
      const user = users[0];

      if (!user || !verifyPassword(user.password, password)) {
        return res.status(401).json({ success: false, message: 'Credenciales inválidas.' });
      }

      if (!user.is_active) {
        return res.status(403).json({ success: false, message: 'Usuario inactivo.' });
      }

      const rolesMap = await loadRolesMap(req.app.locals.db);
      const role = rolesMap.get(Number(user.role_id)) || null;
      const userData = buildAuthUser({
        id: user.id,
        name: [user.first_name, user.last_name].filter(Boolean).join(' ').trim(),
        first_name: user.first_name,
        last_name: user.last_name,
        email: user.email,
      }, role);

      setSessionCookies(req, res, userData);

      return res.json({
        success: true,
        message: 'Login exitoso.',
        data: { token: userData.token, user: userData },
      });
    } catch (err) {
      console.error('Login error:', err);
      return res.status(500).json({ success: false, message: `Error en login: ${err.message}` });
    }
  });

  // POST /api/auth/logout
  router.post('/logout', (req, res) => {
    res.clearCookie(TOKEN_COOKIE, sessionCookieOptions(req, ACCESS_COOKIE_MAX_AGE));
    res.clearCookie(REFRESH_COOKIE, sessionCookieOptions(req, REFRESH_COOKIE_MAX_AGE));
    return res.json({ success: true });
  });

  router.post('/refresh', async (req, res) => {
    const refreshToken = getCookie(req, REFRESH_COOKIE);
    if (!refreshToken) return res.status(401).json({ success: false, message: 'Sesión vencida.' });

    let decoded;
    try {
      decoded = jwt.verify(refreshToken, JWT_SECRET);
      if (decoded.type !== 'refresh') return res.status(401).json({ success: false, message: 'Sesión inválida.' });
    } catch {
      return res.status(401).json({ success: false, message: 'Sesión vencida.' });
    }

    try {
      const [users] = await req.app.locals.db.execute(
        'SELECT id, email, first_name, last_name, is_active, role_id FROM users WHERE id = ?',
        [decoded.id]
      );
      const user = users[0];
      if (!user || !user.is_active) return res.status(401).json({ success: false, message: 'Usuario inactivo o inexistente.' });

      const rolesMap = await loadRolesMap(req.app.locals.db);
      const role = rolesMap.get(Number(user.role_id)) || null;
      const userData = buildAuthUser({
        id: user.id,
        name: [user.first_name, user.last_name].filter(Boolean).join(' ').trim(),
        first_name: user.first_name,
        last_name: user.last_name,
        email: user.email,
      }, role);

      setSessionCookies(req, res, userData);
      return res.json({ success: true, data: { token: userData.token, user: userData } });
    } catch (err) {
      console.error('Session refresh error:', err);
      return res.status(500).json({ success: false, message: 'No se pudo renovar la sesión.' });
    }
  });

  router.get('/me', requireAuth(), async (req, res) => {
    const rolesMap = await loadRolesMap(req.app.locals.db);
    const role = rolesMap.get(Number(req.user.role_id)) || null;
    const userData = buildAuthUser({
      id: req.user.id,
      name: [req.user.first_name, req.user.last_name].filter(Boolean).join(' ').trim(),
      first_name: req.user.first_name,
      last_name: req.user.last_name,
      email: req.user.email,
    }, role);
    setSessionCookies(req, res, userData);
    return res.json({ success: true, data: { token: userData.token, user: userData } });
  });

  // GET /api/auth/users - List all users
  router.get('/users', requireAuth(), async (req, res) => {
    try {
      const [users] = await req.app.locals.db.execute(`
        SELECT u.id, u.email, u.first_name, u.last_name, u.phone, u.avatar, u.is_active, u.status, u.role_id, u.created, u.modified, r.name AS role_name
        FROM users u
        LEFT JOIN roles r ON r.id = u.role_id
        ORDER BY u.id DESC
      `);

      const mapped = users.map((u) => ({
        id: u.id,
        first_name: u.first_name,
        last_name: u.last_name,
        email: u.email,
        is_active: u.is_active,
        roles: u.role_name ? [{ name: u.role_name }] : [],
        phone: u.phone,
        avatar: u.avatar,
        status: u.status,
      }));

      return res.json(mapped);
    } catch (err) {
      console.error('Error fetching users:', err);
      return res.status(500).json({ success: false, message: `Error fetching users: ${err.message}` });
    }
  });

  return router;
}

function requireAuth() {
  return async (req, res, next) => {
    const header = req.headers.authorization;
    const bearerToken = header && header.startsWith('Bearer ')
      ? header.slice('Bearer '.length).trim()
      : '';
    const cookieToken = getCookie(req, TOKEN_COOKIE);
    const token = bearerToken || cookieToken;

    if (!token) {
      return res.status(401).json({ success: false, message: 'Token no proporcionado.' });
    }

    try {
      const decoded = jwt.verify(token, JWT_SECRET);
      const [users] = await req.app.locals.db.execute('SELECT id, password, email, first_name, last_name, is_active, role_id FROM users WHERE id = ?', [decoded.id]);
      const user = users[0];
      if (!user) {
        return res.status(401).json({ success: false, message: 'Usuario no encontrado.' });
      }
      if (!user.is_active) {
        return res.status(403).json({ success: false, message: 'Usuario inactivo.' });
      }
      req.user = user;
      next();
    } catch {
      return res.status(401).json({ success: false, message: 'Token inválido o expirado.' });
    }
  };
}

module.exports = { authRoutes, requireAuth, JWT_SECRET };
