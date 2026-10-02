const express = require('express');
const cors = require('cors');
const path = require('path');
const { initDatabase } = require('./database');
const { authRoutes, requireAuth } = require('./routes/auth');
const { userRoutes } = require('./routes/users');
const dataRoutes = require('./routes/data');

const app = express();
const PORT = process.env.PORT || 3000;
app.set('trust proxy', 1);
const corsOrigins = (process.env.CORS_ORIGINS || process.env.CORS_ORIGIN || 'http://localhost:4200')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

async function bootstrap() {
  // Inicializar base de datos
  const db = await initDatabase();
  app.locals.db = db;

  // Middleware
  app.use(cors({ origin: corsOrigins }));
  app.use(express.json());

  // Los documentos de clientes contienen información personal: solo usuarios autenticados pueden leerlos.
  app.use('/customers', requireAuth(), express.static(path.join(__dirname, 'customers')));
  app.use('/customers', requireAuth(), express.static(path.join(__dirname, 'uploads', 'customers')));
  app.use('/customers', requireAuth(), express.static(path.join(__dirname, '..', 'customers')));
  // La BD guarda rutas relativas como "customers/archivo.jpg"; servirlas
  // desde fotos/ localmente o desde el volumen indicado en Railway.
  const customerMediaDir = process.env.CUSTOMER_MEDIA_DIR || path.join(__dirname, '..', 'fotos', 'customers');
  app.use('/customers', requireAuth(), express.static(customerMediaDir));

  // Rutas públicas
  app.use('/api/auth', authRoutes());
  
  // Rutas de usuarios protegidas; el inicio de sesión permanece público.
  const usersRouter = userRoutes(db);
  app.use('/api/users', requireAuth(), usersRouter);

  app.use('/api/data', requireAuth(), dataRoutes);

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  // Proxy simple para obtener imágenes remotas y evitar problemas de CORS
  app.get('/api/proxy-image', requireAuth(), async (req, res) => {
    const url = req.query.url;
    if (!url || typeof url !== 'string' || !/^https?:\/\//.test(url)) {
      return res.status(400).json({ error: 'Invalid url' });
    }

    try {
      const resp = await fetch(url);
      if (!resp.ok) return res.status(502).json({ error: 'Failed to fetch' });
      const contentType = resp.headers.get('content-type') || 'application/octet-stream';
      const buffer = Buffer.from(await resp.arrayBuffer());
      res.set('Content-Type', contentType);
      res.send(buffer);
    } catch (err) {
      res.status(500).json({ error: 'Proxy error' });
    }
  });

  // En producción, Express sirve el build Angular desde el mismo origen que la API.
  const frontendDist = path.join(__dirname, '..', 'admin-app', 'dist', 'admin-app', 'browser');
  app.use(express.static(frontendDist));
  app.get(/.*/, (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/customers/')) {
      return next();
    }
    res.sendFile(path.join(frontendDist, 'index.html'), (err) => {
      if (err) next(err);
    });
  });

  app.listen(PORT, () => {
    console.log(`✔ Backend corriendo en http://localhost:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('No se pudo iniciar el backend:', err);
  process.exit(1);
});
