const express = require('express');
const cors = require('cors');
const path = require('path');
const { initDatabase } = require('./database');
const { authRoutes, requireAuth } = require('./routes/auth');
const { userRoutes } = require('./routes/users');
const dataRoutes = require('./routes/data');

const app = express();
const PORT = process.env.PORT || 3000;

async function bootstrap() {
  // Inicializar base de datos
  const db = await initDatabase();
  app.locals.db = db;

  // Middleware
  app.use(cors({ origin: 'http://localhost:4200' }));
  app.use(express.json());

  // Archivos de cliente: se exponen desde varias rutas comunes para evitar 404 en fotos importadas
  app.use('/customers', express.static(path.join(__dirname, 'customers')));
  app.use('/customers', express.static(path.join(__dirname, 'uploads', 'customers')));
  app.use('/customers', express.static(path.join(__dirname, '..', 'customers')));

  // Rutas públicas
  app.use('/api/auth', authRoutes());
  
  // Rutas de usuarios públicas (sin protección)
  const usersRouter = userRoutes(db);
  app.use('/api/users', usersRouter);

  // Rutas de datos (públicas para simplificar, en producción agregar requireAuth)
  app.use('/api/data', dataRoutes);

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  // Proxy simple para obtener imágenes remotas y evitar problemas de CORS
  app.get('/api/proxy-image', async (req, res) => {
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
      // allow requests from the frontend dev server
      res.set('Access-Control-Allow-Origin', 'http://localhost:4200');
      res.send(buffer);
    } catch (err) {
      res.status(500).json({ error: 'Proxy error' });
    }
  });

  app.listen(PORT, () => {
    console.log(`✔ Backend corriendo en http://localhost:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('No se pudo iniciar el backend:', err);
  process.exit(1);
});
