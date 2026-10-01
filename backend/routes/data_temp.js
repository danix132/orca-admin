const express = require('express');
const router = express.Router();

/**
 * GET /api/data/pagos
 * Retorna lista de pagos desde MySQL con información del cliente
 */
router.get('/pagos', async (req, res) => {
  try {
    const db = req.app.locals.db;
    // Query ajustado al diagrama de la base de datos proporcionado
    const [payments] = await db.query(
      `SELECT 
        cp.id, 
        cp.contract_id, 
        cp.amount, 
        cp.discount,
        cp.date_payment, 
        TIME_FORMAT(cp.time_payment, '%H:%i:%s') as time_payment,
        cp.month_payment, 
        cp.year_payment, 
        cp.pay_way, 
        cp.observation, 
        cp.status,
        c.first_name, 
        c.last_name,
        CONCAT(a.name, ' - ', ans.name) as antena_sectorial_nombre,
        cc.antenna_no
      FROM contracts_payments cp
      INNER JOIN customers_contracts cc ON cp.contract_id = cc.id
      INNER JOIN customers c ON cc.customer_id = c.id
      LEFT JOIN antennas_sectorials ans ON cc.sectorial_id = ans.id
      LEFT JOIN antennas a ON ans.antenna_id = a.id
      ORDER BY cp.date_payment DESC, cp.time_payment DESC
      LIMIT 1500`
    );
    res.json(payments);
  } catch (err) {
    console.error('Error fetching pagos:', err);
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/data/contratos
 * Retorna lista de contratos
 */
router.get('/contratos', async (req, res) => {
  try {
    const db = req.app.locals.db;
    const [contracts] = await db.query(
      `SELECT 
        cc.id, 
        cc.customer_id, 
        cc.service_id, 
        cc.sectorial_id,
        cc.status,
        cc.date_initial, 
        cc.date_end,
        cc.antenna_no as antenna_numero,
        c.first_name as customer_name,
        c.last_name as customer_lastname,
        s.name as service_name,
        s.price as service_price,
        ans.name as sectorial_name,
        a.id as antenna_id,
        a.name as antenna_name
      FROM customers_contracts cc
      LEFT JOIN customers c ON cc.customer_id = c.id
      LEFT JOIN services s ON cc.service_id = s.id
      LEFT JOIN antennas_sectorials ans ON cc.sectorial_id = ans.id
      LEFT JOIN antennas a ON ans.antenna_id = a.id
      ORDER BY cc.id DESC`
    );
    res.json(contracts);
  } catch (err) {
    console.error('Error fetching contratos:', err);
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/data/clientes
 * Retorna lista de clientes
 */
router.get('/clientes', async (req, res) => {
  try {
    const db = req.app.locals.db;
    const [customers] = await db.query(
      `SELECT c.*, 
              EXISTS(SELECT 1 FROM customers_contracts cc WHERE cc.customer_id = c.id) as has_contract
       FROM customers c 
       ORDER BY c.id DESC`
    );
    res.json(customers);
  } catch (err) {
    console.error('Error fetching clientes:', err);
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/data/antenas
 * Retorna lista de antenas
 */
router.get('/antenas', async (req, res) => {
  try {
    const db = req.app.locals.db;
    const [antennas] = await db.query(
      `SELECT * FROM antennas ORDER BY id`
    );
    res.json(antennas);
  } catch (err) {
    console.error('Error fetching antenas:', err);
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/data/sectoriales
 * Retorna lista de sectores/sectoriales
 */
router.get('/sectoriales', async (req, res) => {
  try {
    const db = req.app.locals.db;
    const [sectorials] = await db.query(
      `SELECT * FROM antennas_sectorials ORDER BY id`
    );
    res.json(sectorials);
  } catch (err) {
    console.error('Error fetching sectoriales:', err);
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/data/servicios
 * Retorna lista de servicios
 */
router.get('/servicios', async (req, res) => {
  try {
    const db = req.app.locals.db;
    const [services] = await db.query(
      `SELECT * FROM services ORDER BY id`
    );
    res.json(services);
  } catch (err) {
    console.error('Error fetching servicios:', err);
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/data/dashboard/resumen
 * Retorna KPIs del dashboard
 */
router.get('/dashboard/resumen', async (req, res) => {
  try {
    const db = req.app.locals.db;
    const today = new Date().toISOString().split('T')[0];

    // Contar clientes con contrato
    const [contractsCount] = await db.query(
      `SELECT COUNT(DISTINCT customer_id) as count FROM customers_contracts WHERE status = 1`
    );

    // Contar clientes activos
    const [activeCount] = await db.query(
      `SELECT COUNT(DISTINCT customer_id) as count FROM customers_contracts WHERE status = 1`
    );

    // Contar clientes suspendidos
    const [suspendedCount] = await db.query(
      `SELECT COUNT(DISTINCT customer_id) as count FROM customers_contracts WHERE status = 2`
    );

    // Pagos pendientes (últimos 30 días sin pago)
    const [pendingCount] = await db.query(
      `SELECT COUNT(DISTINCT cc.customer_id) as count 
       FROM customers_contracts cc
       WHERE cc.status = 1 
       AND NOT EXISTS (
         SELECT 1 FROM contracts_payments cp 
         WHERE cp.contract_id = cc.id 
         AND cp.date_payment >= DATE_SUB(CURDATE(), INTERVAL 30 DAY)
       )`
    );

    // Pagos de hoy
    const [todayPayments] = await db.query(
      `SELECT SUM(amount - discount) as total FROM contracts_payments WHERE DATE(date_payment) = ?`,
      [today]
    );

    // Atrasos: 1 mes, 2 meses, 3+ meses
    const [atrasosData] = await db.query(
      `SELECT 
        SUM(CASE WHEN DATEDIFF(CURDATE(), latest.date_payment) BETWEEN 30 AND 59 THEN 1 ELSE 0 END) as atraso1,
        SUM(CASE WHEN DATEDIFF(CURDATE(), latest.date_payment) BETWEEN 60 AND 89 THEN 1 ELSE 0 END) as atraso2,
        SUM(CASE WHEN DATEDIFF(CURDATE(), latest.date_payment) >= 90 THEN 1 ELSE 0 END) as atraso3
       FROM (
         SELECT DISTINCT cc.customer_id, MAX(cp.date_payment) as date_payment
         FROM customers_contracts cc
         LEFT JOIN contracts_payments cp ON cp.contract_id = cc.id
         WHERE cc.status = 1
         GROUP BY cc.customer_id
       ) latest`
    );

    res.json({
      clientesConContrato: contractsCount[0].count,
      clientesActivos: activeCount[0].count,
      clientesSuspendidos: suspendedCount[0].count,
      pendientesPago: pendingCount[0].count,
      montoDia: todayPayments[0].total || 0,
      atraso1Mes: atrasosData[0].atraso1 || 0,
      atraso2Meses: atrasosData[0].atraso2 || 0,
      atraso3Meses: atrasosData[0].atraso3 || 0,
    });
  } catch (err) {
    console.error('Error building dashboard resumen:', err);
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/data/roles
 * Retorna lista de roles
 */
router.get('/roles', async (req, res) => {
  try {
    const db = req.app.locals.db;
    const [roles] = await db.query(`SELECT * FROM roles ORDER BY id`);
    res.json(roles);
  } catch (err) {
    console.error('Error fetching roles:', err);
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/data/modules
 * Retorna módulos y submódulos para el menú
 */
router.get('/modules', async (req, res) => {
  try {
    const db = req.app.locals.db;
    const [modules] = await db.query(
      `SELECT * FROM modules_items ORDER BY position`
    );
    const [submodules] = await db.query(
      `SELECT * FROM modules_subitems ORDER BY position`
    );
    res.json({ modules, submodules });
  } catch (err) {
    console.error('Error fetching modules:', err);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
