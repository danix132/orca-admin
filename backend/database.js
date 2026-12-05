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
  await ensureNetworkCatalogColumns(pool);
  await ensureContractMediaColumns(pool);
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

async function ensureNetworkCatalogColumns(db) {
  const columns = [
    ['antennas', 'location', 'VARCHAR(255) NULL'],
    ['antennas', 'coordinates', 'VARCHAR(100) NULL'],
    ['antennas_sectorials', 'frequency', 'VARCHAR(100) NULL'],
    ['antennas_sectorials', 'description', 'TEXT NULL'],
  ];

  for (const [table, column, definition] of columns) {
    const [existing] = await db.query(`SHOW COLUMNS FROM ${table} LIKE '${column}'`);
    if (existing.length > 0) continue;

    try {
      await db.query(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    } catch (error) {
      if (error.code !== 'ER_DUP_FIELDNAME') throw error;
    }
  }
}

// Documentos, ubicación, referencia de la casa e IP viven en el contrato porque un cliente puede tener varios.
const CONTRACT_MEDIA_COLUMNS = [
  ['photo', "VARCHAR(255) NOT NULL DEFAULT ''"],
  ['bill', "VARCHAR(255) NOT NULL DEFAULT ''"],
  ['ine1', "VARCHAR(255) NOT NULL DEFAULT ''"],
  ['ine2', "VARCHAR(255) NOT NULL DEFAULT ''"],
  ['latitude', "VARCHAR(150) NOT NULL DEFAULT ''"],
  ['longitude', "VARCHAR(150) NOT NULL DEFAULT ''"],
  ['ip_address', 'VARCHAR(45) NULL'],
  ['house_reference', 'TEXT NULL'],
];
const CONTRACT_MEDIA_BACKFILL = 'contract_media_from_customers_v1';
const CONTRACT_REFERENCE_BACKFILL = 'contract_house_reference_from_customers_v1';

async function ensureContractMediaColumns(db) {
  const [existing] = await db.query('SHOW COLUMNS FROM customers_contracts');
  const present = new Set(existing.map(column => column.Field));
  const missing = CONTRACT_MEDIA_COLUMNS.filter(([column]) => !present.has(column));

  if (missing.length > 0) {
    try {
      await db.query(`ALTER TABLE customers_contracts ${missing.map(([column, definition]) => `ADD COLUMN ${column} ${definition}`).join(', ')}`);
    } catch (error) {
      if (error.code !== 'ER_DUP_FIELDNAME') throw error;
    }
  }

  await copyCustomerDataToContracts(db);
}

async function runOnce(db, name, migrate) {
  const [done] = await db.query('SELECT name FROM app_migrations WHERE name = ?', [name]);
  if (done.length > 0) return;

  await migrate();
  await db.query('INSERT INTO app_migrations (name) VALUES (?)', [name]);
}

// Cada copia se ejecuta una sola vez: cada contrato conserva lo que tenía su cliente.
async function copyCustomerDataToContracts(db) {
  await db.query('CREATE TABLE IF NOT EXISTS app_migrations (name VARCHAR(100) NOT NULL PRIMARY KEY, applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)');

  await runOnce(db, CONTRACT_MEDIA_BACKFILL, async () => {
    await db.query(
      `UPDATE customers_contracts cc
       JOIN customers c ON c.id = cc.customer_id
       SET cc.photo = c.photo, cc.bill = c.bill, cc.ine1 = c.ine1, cc.ine2 = c.ine2
       WHERE cc.photo = '' AND cc.bill = '' AND cc.ine1 = '' AND cc.ine2 = ''`
    );
    await db.query(
      `UPDATE customers_contracts cc
       JOIN customers c ON c.id = cc.customer_id
       SET cc.latitude = c.latitude, cc.longitude = c.longitude
       WHERE cc.latitude = '' AND cc.longitude = ''`
    );
  });

  await runOnce(db, CONTRACT_REFERENCE_BACKFILL, async () => {
    await db.query(
      `UPDATE customers_contracts cc
       JOIN customers c ON c.id = cc.customer_id
       SET cc.house_reference = c.house_reference
       WHERE cc.house_reference IS NULL`
    );
  });
}

module.exports = { initDatabase, ensureHouseReferenceColumn, ensureNetworkCatalogColumns, ensureContractMediaColumns };
