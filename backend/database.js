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
  await ensureHouseReferenceColumn(pool);
  return pool;
}

async function ensureHouseReferenceColumn(db) {
  const [columns] = await db.query("SHOW COLUMNS FROM customers LIKE 'house_reference'");
  if (columns.length > 0) return;

  try {
    await db.query('ALTER TABLE customers ADD COLUMN house_reference TEXT NULL');
  } catch (error) {
    if (error.code !== 'ER_DUP_FIELDNAME') throw error;
  }
}

module.exports = { initDatabase, ensureHouseReferenceColumn };
