const mysql = require('mysql2/promise');

const DEFAULT_CONFIG = {
  host: 'mysql.railway.internal',
  port: 3306,
  user: 'root',
  password: '',
  database: 'prod_orca',
};

function getDbConfig() {
  const host = process.env.DB_HOST || process.env.MYSQLHOST || DEFAULT_CONFIG.host;
  const sslMode = process.env.DB_SSL_MODE;

  return {
    host,
    port: Number(process.env.DB_PORT || process.env.MYSQLPORT || DEFAULT_CONFIG.port),
    user: process.env.DB_USER || process.env.MYSQLUSER || DEFAULT_CONFIG.user,
    password: process.env.DB_PASSWORD || process.env.MYSQLPASSWORD || DEFAULT_CONFIG.password,
    database: process.env.DB_NAME || process.env.MYSQLDATABASE || DEFAULT_CONFIG.database,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    enableKeepAlive: true,
    keepAliveInitialDelay: 10000,
    ssl: sslMode === 'REQUIRED'
      ? { rejectUnauthorized: String(process.env.DB_SSL_REJECT_UNAUTHORIZED || 'false').toLowerCase() === 'true' }
      : sslMode === 'DISABLED' || host.endsWith('.railway.internal')
        ? undefined
        : DEFAULT_CONFIG.ssl,
  };
}

async function initDatabase() {
  const pool = mysql.createPool(getDbConfig());
  // Verificar conexión haciendo un ping
  const conn = await pool.getConnection();
  await conn.ping();
  conn.release();
  return pool;
}

module.exports = { initDatabase };
