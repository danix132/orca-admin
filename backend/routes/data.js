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

          // Activos (Clientes principales cuyo status es 1)
      const [activeCountData] = await db.query('SELECT COUNT(*) as count FROM customers WHERE status = 1');
      const activeCountVal = activeCountData[0].count;
  
      // Suspendidos (Solo contratos explícitamente marcados S)
      const [suspendedCountData] = await db.query("SELECT COUNT(DISTINCT customer_id) as count FROM customers_contracts WHERE active = 'S'");
      const suspendedCountVal = suspendedCountData[0].count;

      // Con contrato
      const contractsCount = [{ count: activeCountVal + suspendedCountVal }];
      const activeCount = [{ count: activeCountVal }];
      const suspendedCount = [{ count: suspendedCountVal }];

    // Pagos del dia
    const [todayPayments] = await db.query(
      `SELECT 
        SUM(amount) as monto_dia,
        SUM(discount) as descuento_dia,
        SUM(CASE WHEN require_tax = 1 THEN (amount - discount) * 0.16 ELSE 0 END) as iva_dia
       FROM contracts_payments 
       WHERE DATE(date_payment) = CURDATE()`
    );

    const monto = Number(todayPayments[0].monto_dia || 0);
    const desc = Number(todayPayments[0].descuento_dia || 0);
    const iva = Number(todayPayments[0].iva_dia || 0);
    const totalNeto = monto - desc + iva;

// Calcular pendientes de fotografia (clientes activos sin todas las fotos necesarias)
      const [pendientesFoto] = await db.query(
        `SELECT COUNT(*) as count FROM customers
         WHERE status = 1 
         AND (photo IS NULL OR photo = '' 
         OR bill IS NULL OR bill = ''
         OR ine1 IS NULL OR ine1 = ''
         OR ine2 IS NULL OR ine2 = '')`
    );

// Calcular atrasos (solo para contratos activos ligados a clientes activos)
    const [atrasosData] = await db.query(
        `SELECT 
          SUM(CASE WHEN DATEDIFF(CURDATE(), IFNULL(latest.ultimo_pago, cc.date_initial)) BETWEEN 30 AND 59 THEN 1 ELSE 0 END) as atraso1,
          SUM(CASE WHEN DATEDIFF(CURDATE(), IFNULL(latest.ultimo_pago, cc.date_initial)) BETWEEN 60 AND 89 THEN 1 ELSE 0 END) as atraso2,
          SUM(CASE WHEN DATEDIFF(CURDATE(), IFNULL(latest.ultimo_pago, cc.date_initial)) >= 90 THEN 1 ELSE 0 END) as atraso3,
          SUM(CASE WHEN DATEDIFF(CURDATE(), IFNULL(latest.ultimo_pago, cc.date_initial)) >= 30 THEN 1 ELSE 0 END) as pendiente_total
         FROM customers_contracts cc
         JOIN customers c ON cc.customer_id = c.id
         LEFT JOIN (
           SELECT contract_id, MAX(date_payment) as ultimo_pago
           FROM contracts_payments
           GROUP BY contract_id
         ) latest ON latest.contract_id = cc.id
         WHERE cc.status = 1 AND c.status = 1`
    );

    res.json({
      clientesConContrato: contractsCount[0].count,
      clientesActivos: activeCount[0].count,
      clientesSuspendidos: suspendedCount[0].count,
      pendientesPago: atrasosData[0].pendiente_total || 0,
      pendientesFotografia: pendientesFoto[0].count,
      atraso1Mes: atrasosData[0].atraso1 || 0,
      atraso2Meses: atrasosData[0].atraso2 || 0,
      atraso3Meses: atrasosData[0].atraso3 || 0,
      montoDia: monto,
      descuentoDia: desc,
      ivaDia: iva,
      totalNetoDia: totalNeto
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

// === ENDPOINTS DE ELIMINACION ===

router.delete('/pagos/:id', async (req, res) => {
  try {
    const db = req.app.locals.db;
    const { id } = req.params;
    await db.query(`DELETE FROM contracts_payments WHERE id = ?`, [id]);
    res.json({ success: true, message: 'Pago eliminado' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/contratos/:id', async (req, res) => {
  try {
    const db = req.app.locals.db;
    const { id } = req.params;
    // Eliminamos primero los pagos para que no haya conflicto de llave foránea
    await db.query(`DELETE FROM contracts_payments WHERE contract_id = ?`, [id]);
    await db.query(`DELETE FROM customers_contracts WHERE id = ?`, [id]);
    res.json({ success: true, message: 'Contrato eliminado' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/clientes/:id', async (req, res) => {
  try {
    const db = req.app.locals.db;
    const { id } = req.params;
    // Buscamos si tiene contratos
    const [contracts] = await db.query(`SELECT id FROM customers_contracts WHERE customer_id = ?`, [id]);
    for (const c of contracts) {
      await db.query(`DELETE FROM contracts_payments WHERE contract_id = ?`, [c.id]);
    }
    await db.query(`DELETE FROM customers_contracts WHERE customer_id = ?`, [id]);
    await db.query(`DELETE FROM customers WHERE id = ?`, [id]);
    res.json({ success: true, message: 'Cliente eliminado' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// === ENDPOINTS DE CREACION Y EDICION ===

router.post('/clientes', async (req, res) => {
  try {
    const db = req.app.locals.db;
    const { nombre, apellidos, direccion, comunidad, telefono, esCliente, activo } = req.body;
    const isCust = esCliente ? 1 : 0;
    const isAct = activo ? 1 : 0;
    
    // Generar fechas para created y modified ya que la BD lo requiere
    const now = new Date().toISOString().slice(0, 19).replace('T', ' ');

    const [result] = await db.query(
      `INSERT INTO customers (first_name, last_name, address, city, phone, is_customer, active, status, created, modified, latitude, longitude, photo, bill, ine1, ine2)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        nombre || '', 
        apellidos || '', 
        direccion || '', 
        comunidad || '', 
        telefono || '', 
        isCust, 
        isAct, 
        1, 
        now, 
        now,
        0, // latitude
        0, // longitude
        '', // photo
        '', // bill
        '', // ine1
        ''  // ine2
      ]
    );
    res.json({ success: true, id: result.insertId });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/clientes/:id', async (req, res) => {
  try {
    const db = req.app.locals.db;
    const { id } = req.params;
    const { nombre, apellidos, direccion, comunidad, telefono, esCliente, activo } = req.body;
    const isCust = esCliente ? 1 : 0;
    const isAct = activo ? 1 : 0;
    const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
    
    // Actualizar también la fecha de modificado
    await db.query(
      `UPDATE customers SET first_name=?, last_name=?, address=?, city=?, phone=?, is_customer=?, active=?, modified=? WHERE id=?`,
      [nombre, apellidos, direccion || '', comunidad || '', telefono || '', isCust, isAct, now, id]
    );
    res.json({ success: true, message: 'Cliente actualizado' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/contratos', async (req, res) => {
  try {
    const db = req.app.locals.db;
    const { clienteId, servicioId, sectorialId, antenaId, fechaInicio, status } = req.body;
    
    // Status (Activo = 1, Suspendido = 0, Cancelado = 2/3)
    let contractStatus = 1;
    if (status === 'Suspendido') contractStatus = 0;
    else if (status === 'Cancelado') contractStatus = 2; // O lo que uses en tu BD

    const defaultAntennaNo = antenaId || 0; // Default en caso de que falte
    const fallbackDateEnd = new Date(new Date().setFullYear(new Date().getFullYear() + 1)).toISOString().slice(0, 10); // +1 año
    
    const [result] = await db.query(
      `INSERT INTO customers_contracts (customer_id, service_id, sectorial_id, date_initial, date_end, status, active, antenna_no, contract_no)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [clienteId, servicioId, sectorialId, fechaInicio, fallbackDateEnd, contractStatus, contractStatus === 1 ? 1 : 0, defaultAntennaNo, String(Date.now()).slice(-6)]
    );
    
    // Al mismo tiempo asegurar que el cliente tenga is_customer = 1 y el status = 1 (si esta activo)
    if (contractStatus === 1) {
      await db.query(`UPDATE customers SET is_customer=1, status=1 WHERE id=?`, [clienteId]);
    }
    
    res.json({ success: true, id: result.insertId });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/contratos/:id', async (req, res) => {
  try {
    const db = req.app.locals.db;
    const { id } = req.params;
    const { clienteId, servicioId, sectorialId, fechaInicio, fechaFin, status } = req.body;
    
    let contractStatus = 1;
    if (status === 'Suspendido') contractStatus = 0;
    else if (status === 'Cancelado') contractStatus = 2;

    await db.query(
      `UPDATE customers_contracts SET customer_id=?, service_id=?, sectorial_id=?, date_initial=?, date_end=?, status=?, active=? WHERE id=?`,
      [clienteId, servicioId, sectorialId, fechaInicio, fechaFin || null, contractStatus, contractStatus === 1 ? 1 : 0, id]
    );
    res.json({ success: true, message: 'Contrato actualizado' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;




