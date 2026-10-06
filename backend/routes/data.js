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

router.get('/reportes/pagos-clientes', async (req, res) => {
  try {
    const db = req.app.locals.db;
    const months = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
    const paymentWays = { Efectivo: 'E', Transferencia: 'T', 'Depósito': 'D', Tarjeta: 'C' };
    const monthValue = req.query.mes ? (months.indexOf(req.query.mes) + 1 || Number(req.query.mes)) : 0;
    const conditions = [];
    const values = [];
    const debtConditions = [];
    const debtValues = [];
    if (monthValue >= 1 && monthValue <= 12) { conditions.push('cp.month_payment = ?'); values.push(String(monthValue).padStart(2, '0')); }
    if (Number(req.query.anio)) { conditions.push('cp.year_payment = ?'); values.push(String(Number(req.query.anio))); }
    if (paymentWays[req.query.formaPago]) { conditions.push('cp.pay_way = ?'); values.push(paymentWays[req.query.formaPago]); }
    if (Number(req.query.antenaId)) {
      conditions.push('a.id = ?'); values.push(Number(req.query.antenaId));
      debtConditions.push('a2.id = ?'); debtValues.push(Number(req.query.antenaId));
    }
    if (Number(req.query.sectorialId)) {
      conditions.push('ans.id = ?'); values.push(Number(req.query.sectorialId));
      debtConditions.push('ans2.id = ?'); debtValues.push(Number(req.query.sectorialId));
    }

    const [data] = await db.query(
      `SELECT c.id AS clienteId,
              CONCAT(c.first_name, ' ', c.last_name) AS clienteNombre,
              COUNT(DISTINCT cc.id) AS contratos,
              COUNT(cp.id) AS totalPagos,
              SUM(cp.amount - COALESCE(cp.discount, 0) + CASE WHEN cp.require_tax = 1 THEN (cp.amount - COALESCE(cp.discount, 0)) * 0.16 ELSE 0 END) AS totalPagado,
              GROUP_CONCAT(DISTINCT CONCAT(a.name, ' - ', ans.name) ORDER BY a.name, ans.name SEPARATOR ', ') AS antenaSectorial,
              (SELECT SUM(GREATEST(COALESCE(s2.price, 0) - COALESCE((
                SELECT SUM(p2.amount - COALESCE(p2.discount, 0)) FROM contracts_payments p2
                WHERE p2.contract_id = cc2.id
                  AND p2.month_payment = LPAD(MONTH(CURDATE()), 2, '0')
                  AND p2.year_payment = YEAR(CURDATE())
              ), 0), 0))
               FROM customers_contracts cc2
               LEFT JOIN services s2 ON s2.id = cc2.service_id
               LEFT JOIN antennas_sectorials ans2 ON cc2.sectorial_id = ans2.id
               LEFT JOIN antennas a2 ON ans2.antenna_id = a2.id
               WHERE cc2.customer_id = c.id AND cc2.status = 1
                 ${debtConditions.length ? `AND ${debtConditions.join(' AND ')}` : ''}) AS adeudo
       FROM contracts_payments cp
       INNER JOIN customers_contracts cc ON cp.contract_id = cc.id
       INNER JOIN customers c ON cc.customer_id = c.id
       LEFT JOIN antennas_sectorials ans ON cc.sectorial_id = ans.id
       LEFT JOIN antennas a ON ans.antenna_id = a.id
       ${conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''}
       GROUP BY c.id, c.first_name, c.last_name
       ORDER BY c.first_name, c.last_name`,
      [...debtValues, ...values]
    );
    const normalized = data.map(row => ({
      ...row,
      clienteId: Number(row.clienteId),
      contratos: Number(row.contratos),
      totalPagos: Number(row.totalPagos),
      totalPagado: Number(row.totalPagado || 0),
      adeudo: Number(row.adeudo || 0),
    }));
    res.json({
      data: normalized,
      resumen: {
        totalClientes: normalized.length,
        totalRecaudado: normalized.reduce((sum, row) => sum + row.totalPagado, 0),
        totalAdeudos: normalized.reduce((sum, row) => sum + row.adeudo, 0),
        clientesConAdeudo: normalized.filter(row => row.adeudo > 0).length,
      },
    });
  } catch (err) {
    console.error('Error building payment report:', err);
    res.status(500).json({ error: err.message });
  }
});

const MESES_ABREVIADOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MESES_PAGO = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

function generarPeriodosPagoPendientes(primerMesPendiente, mesActual) {
  const inicio = String(primerMesPendiente || '').match(/^(\d{4})-(\d{2})/);
  const actual = String(mesActual || '').match(/^(\d{4})-(\d{2})/);
  if (!inicio || !actual) return [];

  const primerMes = Number(inicio[1]) * 12 + Number(inicio[2]) - 1;
  const ultimoMes = Number(actual[1]) * 12 + Number(actual[2]) - 1;
  if (Number(inicio[2]) < 1 || Number(inicio[2]) > 12 || Number(actual[2]) < 1 || Number(actual[2]) > 12 || primerMes > ultimoMes) return [];

  return Array.from({ length: ultimoMes - primerMes + 1 }, (_, index) => {
    const mesAbsoluto = primerMes + index;
    return { mes: MESES_PAGO[mesAbsoluto % 12], anio: Math.floor(mesAbsoluto / 12) };
  });
}

router.get('/pagos/contratos/:id/periodos-pendientes', async (req, res) => {
  try {
    const [rows] = await req.app.locals.db.query(
      `SELECT DATE_FORMAT(
                COALESCE(
                  DATE_ADD(latest.ultimo_mes_pagado, INTERVAL 1 MONTH),
                  DATE_FORMAT(cc.date_initial, '%Y-%m-01'),
                  CURDATE()
                ),
                '%Y-%m-01'
              ) AS primerMesPendiente,
              DATE_FORMAT(CURDATE(), '%Y-%m-01') AS mesActual
       FROM customers_contracts cc
       LEFT JOIN (
         SELECT contract_id,
                MAX(STR_TO_DATE(CONCAT(LPAD(year_payment, 4, '0'), '-', LPAD(month_payment, 2, '0'), '-01'), '%Y-%m-%d')) AS ultimo_mes_pagado
         FROM contracts_payments
         WHERE CAST(month_payment AS UNSIGNED) BETWEEN 1 AND 12
         GROUP BY contract_id
       ) latest ON latest.contract_id = cc.id
       WHERE cc.id = ? AND cc.status = 1 AND cc.active = 'A'
       GROUP BY cc.id, cc.date_initial, latest.ultimo_mes_pagado`,
      [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'No se encontró un contrato activo.' });
    res.json({ periodosPendientes: generarPeriodosPagoPendientes(rows[0].primerMesPendiente, rows[0].mesActual) });
  } catch (err) {
    console.error('Error reading pending contract payment periods:', err);
    res.status(500).json({ error: err.message });
  }
});

function generarMesesPendientes(primerMesPendiente, cantidad) {
  const coincidencia = String(primerMesPendiente || '').match(/^(\d{4})-(\d{2})/);
  const total = Number(cantidad);
  if (!coincidencia || !Number.isInteger(total) || total <= 0) return [];

  const anioInicial = Number(coincidencia[1]);
  const mesInicial = Number(coincidencia[2]);
  if (mesInicial < 1 || mesInicial > 12) return [];
  const cruzaAnio = mesInicial - 1 + total > 12;

  return Array.from({ length: total }, (_, indice) => {
    const mesAbsoluto = mesInicial - 1 + indice;
    const mes = MESES_ABREVIADOS[mesAbsoluto % 12];
    const anio = anioInicial + Math.floor(mesAbsoluto / 12);
    return cruzaAnio ? `${mes} ${anio}` : mes;
  });
}

router.get('/reportes/corte-clientes', async (req, res) => {
  try {
    const db = req.app.locals.db;
    const [rows] = await db.query(
      `SELECT overdue_contracts.*,
              ROUND(overdue_contracts.mesesAtraso * overdue_contracts.mensualidad, 2) AS adeudo
       FROM (
         SELECT cc.id AS contratoId,
                c.id AS clienteId,
                CONCAT_WS(' ', c.first_name, c.last_name) AS clienteNombre,
            COALESCE(ans.id, 0) AS sectorialId,
            COALESCE(a.id, 0) AS torreId,
                COALESCE(c.city, '') AS comunidad,
                COALESCE(c.address, '') AS direccion,
                COALESCE(c.house_reference, '') AS referencia,
                COALESCE(c.phone, '') AS telefono,
                CONCAT('C-', cc.id) AS numeroContrato,
                COALESCE(cc.antenna_no, '') AS numeroAntena,
                CONCAT_WS(' - ', a.name, ans.name) AS antenaSectorial,
            COALESCE(a.name, '') AS torreNombre,
            COALESCE(ans.name, '') AS sectorialNombre,
                COALESCE(s.name, '') AS servicio,
                COALESCE(s.price, 0) AS mensualidad,
                DATE_FORMAT(
                  COALESCE(
                    DATE_ADD(latest.ultimo_mes_pagado, INTERVAL 1 MONTH),
                    DATE_FORMAT(cc.date_initial, '%Y-%m-01'),
                    CURDATE()
                  ),
                  '%Y-%m-01'
                ) AS primerMesPendiente,
                TIMESTAMPDIFF(MONTH,
                  COALESCE(latest.ultimo_mes_pagado, DATE_FORMAT(cc.date_initial, '%Y-%m-01'), CURDATE()),
                  CURDATE()) AS mesesAtraso
         FROM customers_contracts cc
         JOIN customers c ON cc.customer_id = c.id
         LEFT JOIN services s ON s.id = cc.service_id
         LEFT JOIN antennas_sectorials ans ON cc.sectorial_id = ans.id
         LEFT JOIN antennas a ON ans.antenna_id = a.id
         LEFT JOIN (
           SELECT contract_id,
                  MAX(STR_TO_DATE(CONCAT(LPAD(year_payment, 4, '0'), '-', LPAD(month_payment, 2, '0'), '-01'), '%Y-%m-%d')) AS ultimo_mes_pagado
           FROM contracts_payments
           WHERE CAST(month_payment AS UNSIGNED) BETWEEN 1 AND 12
           GROUP BY contract_id
         ) latest ON latest.contract_id = cc.id
         WHERE cc.status = 1 AND cc.active = 'A' AND c.status = 1
       ) overdue_contracts
       WHERE overdue_contracts.mesesAtraso > 0
       ORDER BY overdue_contracts.comunidad, overdue_contracts.clienteNombre, overdue_contracts.contratoId`
    );
    res.json({
      data: rows.map(row => {
        const mesesAtraso = Number(row.mesesAtraso);
        return {
          ...row,
          contratoId: Number(row.contratoId),
          clienteId: Number(row.clienteId),
          sectorialId: Number(row.sectorialId || 0),
          torreId: Number(row.torreId || 0),
          mesesAtraso,
          mesesPendientes: generarMesesPendientes(row.primerMesPendiente, mesesAtraso),
          mensualidad: Number(row.mensualidad || 0),
          adeudo: Number(row.adeudo || 0),
        };
      }),
    });
  } catch (err) {
    console.error('Error building customer cutoff report:', err);
    res.status(500).json({ error: err.message });
  }
});

const CORTE_ORDER_SETTING_KEY = 'corte_clientes_orden_sectoriales';

router.get('/reportes/corte-clientes/orden', async (req, res) => {
  try {
    const [rows] = await req.app.locals.db.query(
      'SELECT setting_value FROM app_report_settings WHERE setting_key = ?',
      [CORTE_ORDER_SETTING_KEY]
    );
    let order = rows[0]?.setting_value ?? [];
    if (typeof order === 'string') {
      try { order = JSON.parse(order); } catch { order = []; }
    }
    const ordenSectoriales = Array.isArray(order)
      ? [...new Set(order.map(Number).filter(id => Number.isInteger(id) && id > 0))]
      : [];
    res.json({ ordenSectoriales });
  } catch (err) {
    if (err.code === 'ER_NO_SUCH_TABLE') return res.json({ ordenSectoriales: [] });
    console.error('Error reading customer cutoff order:', err);
    res.status(500).json({ error: err.message });
  }
});

router.put('/reportes/corte-clientes/orden', async (req, res) => {
  const requestedOrder = req.body?.ordenSectoriales;
  if (!Array.isArray(requestedOrder) || requestedOrder.length > 1000
    || requestedOrder.some(id => !Number.isInteger(Number(id)) || Number(id) <= 0)
    || new Set(requestedOrder.map(Number)).size !== requestedOrder.length) {
    return res.status(400).json({ error: 'El orden de sectoriales no es válido.' });
  }

  const order = requestedOrder.map(Number);
  try {
    const db = req.app.locals.db;
    await db.query(
      `CREATE TABLE IF NOT EXISTS app_report_settings (
         setting_key VARCHAR(100) NOT NULL PRIMARY KEY,
         setting_value JSON NOT NULL,
         updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
       ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`
    );
    await db.query(
      `INSERT INTO app_report_settings (setting_key, setting_value)
       VALUES (?, ?)
       ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_at = CURRENT_TIMESTAMP`,
      [CORTE_ORDER_SETTING_KEY, JSON.stringify(order)]
    );
    res.json({ success: true, ordenSectoriales: order });
  } catch (err) {
    console.error('Error saving customer cutoff order:', err);
    res.status(500).json({ error: err.message });
  }
});

router.get('/reportes/ingresos-mes', async (req, res) => {
  try {
    const db = req.app.locals.db;
    const months = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
    const paymentWays = { Efectivo: 'E', Transferencia: 'T', 'Depósito': 'D', Tarjeta: 'C' };
    const monthValue = req.query.mes ? (months.indexOf(req.query.mes) + 1 || Number(req.query.mes)) : 0;
    const conditions = [];
    const values = [];
    if (monthValue >= 1 && monthValue <= 12) { conditions.push('month_payment = ?'); values.push(String(monthValue).padStart(2, '0')); }
    const year = Number(req.query.anio);
    if (year) { conditions.push('year_payment = ?'); values.push(String(year)); }
    if (paymentWays[req.query.formaPago]) { conditions.push('pay_way = ?'); values.push(paymentWays[req.query.formaPago]); }
    const [rows] = await db.query(
      `SELECT month_payment AS mes,
              year_payment AS anio,
              pay_way AS formaPago,
              COUNT(*) AS totalPagos,
              SUM(amount) AS ingresosBrutos,
              SUM(CASE WHEN require_tax = 1 THEN (amount - COALESCE(discount, 0)) * 0.16 ELSE 0 END) AS iva,
              SUM(amount - COALESCE(discount, 0) + CASE WHEN require_tax = 1 THEN (amount - COALESCE(discount, 0)) * 0.16 ELSE 0 END) AS ingresosNetos
       FROM contracts_payments
            ${conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''}
       GROUP BY month_payment, year_payment, pay_way
       ORDER BY CAST(month_payment AS UNSIGNED), pay_way`,
                values
    );
    const monthNames = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
    const wayNames = { E: 'Efectivo', T: 'Transferencia', D: 'Depósito', C: 'Tarjeta' };
    const byMonth = new Map();
    for (const row of rows) {
      const monthNumber = Number(row.mes);
      if (monthNumber < 1 || monthNumber > 12) continue;
      const rowYear = Number(row.anio);
      const monthKey = `${rowYear}-${String(monthNumber).padStart(2, '0')}`;
      const entry = byMonth.get(monthKey) || {
        mes: monthNames[monthNumber - 1], anio: rowYear, totalPagos: 0,
        ingresosBrutos: 0, iva: 0, ingresosNetos: 0, ingresosPorForma: {},
      };
      const forma = wayNames[row.formaPago] || row.formaPago || 'Otro';
      entry.totalPagos += Number(row.totalPagos || 0);
      entry.ingresosBrutos += Number(row.ingresosBrutos || 0);
      entry.iva += Number(row.iva || 0);
      entry.ingresosNetos += Number(row.ingresosNetos || 0);
      entry.ingresosPorForma[forma] = Number(row.ingresosNetos || 0);
      byMonth.set(monthKey, entry);
    }
    const data = [...byMonth.values()];
    const ingresosBrutos = data.reduce((sum, row) => sum + row.ingresosBrutos, 0);
    const totalAnual = data.reduce((sum, row) => sum + row.ingresosNetos, 0);
    const totalIva = data.reduce((sum, row) => sum + row.iva, 0);
    const totalPagos = data.reduce((sum, row) => sum + row.totalPagos, 0);
    const ingresosPorForma = {};
    for (const row of data) {
      for (const [forma, total] of Object.entries(row.ingresosPorForma)) {
        ingresosPorForma[forma] = (ingresosPorForma[forma] || 0) + total;
      }
    }
    res.json({
      data,
      resumen: { ingresosBrutos, totalAnual, totalIva, totalPagos, promedioPorMes: data.length ? totalAnual / data.length : 0, ingresosPorForma },
    });
  } catch (err) {
    console.error('Error building monthly income report:', err);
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

          // Match the legacy dashboard's current active customer cohort.
      const [activeCountData] = await db.query(
        `SELECT COUNT(DISTINCT c.id) as count
         FROM customers_contracts cc
         INNER JOIN customers c ON c.id = cc.customer_id
         WHERE cc.status = 1 AND cc.active = 'A'
           AND c.status = 1`
      );
      const activeCountVal = activeCountData[0].count;
  
      // Match the legacy dashboard by excluding non-current suspended contracts.
      const [suspendedCountData] = await db.query(
        "SELECT COUNT(DISTINCT customer_id) as count FROM customers_contracts WHERE status = 1 AND active = 'S'"
      );
      const suspendedCountVal = suspendedCountData[0].count;

      // Con contrato
      const contractsCount = [{ count: activeCountVal + suspendedCountVal }];
      const activeCount = [{ count: activeCountVal }];
      const suspendedCount = [{ count: suspendedCountVal }];

    const fechaResumen = typeof req.query.fecha === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.fecha)
      ? req.query.fecha
      : null;

    // Use the browser's local calendar day when provided.
    const [todayPayments] = await db.query(
      `SELECT 
        SUM(amount) as monto_dia,
        SUM(discount) as descuento_dia,
        SUM(CASE WHEN require_tax = 1 THEN (amount - COALESCE(discount, 0)) * 0.16 ELSE 0 END) as iva_dia
       FROM contracts_payments 
      WHERE date_payment = COALESCE(?, CURDATE())`,
          [fechaResumen]
    );

    const monto = Number(todayPayments[0].monto_dia || 0);
    const desc = Number(todayPayments[0].descuento_dia || 0);
    const iva = Number(todayPayments[0].iva_dia || 0);
    const totalNeto = monto - desc + iva;

// Match the legacy dashboard: pending photography means the photo is missing
// for a customer with a current active contract.
      const [pendientesFoto] = await db.query(
        `SELECT COUNT(*) as count FROM customers
         WHERE status = 1 AND (photo IS NULL OR photo = '')
         AND EXISTS (
           SELECT 1 FROM customers_contracts cc
           WHERE cc.customer_id = customers.id AND cc.status = 1 AND cc.active = 'A'
         )
         `
    );

// Calculate overdue periods only for current active contracts and customers.
    const [atrasosData] = await db.query(
        `SELECT
          SUM(CASE WHEN meses_atraso <= 0 THEN 1 ELSE 0 END) AS al_corriente,
          SUM(CASE WHEN meses_atraso = 1 THEN 1 ELSE 0 END) AS atraso1,
          SUM(CASE WHEN meses_atraso = 2 THEN 1 ELSE 0 END) AS atraso2,
          SUM(CASE WHEN meses_atraso >= 3 THEN 1 ELSE 0 END) AS atraso3,
          SUM(CASE WHEN meses_atraso > 0 THEN 1 ELSE 0 END) AS pendiente_total
         FROM (
           SELECT TIMESTAMPDIFF(MONTH,
             COALESCE(latest.ultimo_mes_pagado, DATE_FORMAT(cc.date_initial, '%Y-%m-01'), CURDATE()),
             CURDATE()) AS meses_atraso
           FROM customers_contracts cc
           JOIN customers c ON cc.customer_id = c.id
           LEFT JOIN (
             SELECT contract_id,
                    MAX(STR_TO_DATE(CONCAT(LPAD(year_payment, 4, '0'), '-', LPAD(month_payment, 2, '0'), '-01'), '%Y-%m-%d')) AS ultimo_mes_pagado
             FROM contracts_payments
             WHERE CAST(month_payment AS UNSIGNED) BETWEEN 1 AND 12
             GROUP BY contract_id
           ) latest ON latest.contract_id = cc.id
           WHERE cc.status = 1 AND cc.active = 'A'
             AND c.status = 1
         ) overdue_periods`
    );

    res.json({
      clientesConContrato: contractsCount[0].count,
      clientesActivos: activeCount[0].count,
      clientesSuspendidos: suspendedCount[0].count,
      pendientesPago: atrasosData[0].pendiente_total || 0,
      pendientesFotografia: pendientesFoto[0].count,
      alCorriente: atrasosData[0].al_corriente || 0,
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

router.get('/dashboard/clientes-atraso', async (req, res) => {
  try {
    const levels = {
      'al-corriente': '<= 0',
      '1-mes': '= 1',
      '2-meses': '= 2',
      '3-mas': '>= 3',
    };
    const condition = levels[req.query.nivel];
    if (!condition) return res.status(400).json({ error: 'Nivel de atraso no válido.' });

    const [rows] = await req.app.locals.db.query(
      `SELECT DISTINCT customer_id
       FROM (
         SELECT cc.customer_id,
                TIMESTAMPDIFF(MONTH,
                  COALESCE(latest.ultimo_mes_pagado, DATE_FORMAT(cc.date_initial, '%Y-%m-01'), CURDATE()),
                  CURDATE()) AS meses_atraso
         FROM customers_contracts cc
         JOIN customers c ON cc.customer_id = c.id
         LEFT JOIN (
           SELECT contract_id,
                  MAX(STR_TO_DATE(CONCAT(LPAD(year_payment, 4, '0'), '-', LPAD(month_payment, 2, '0'), '-01'), '%Y-%m-%d')) AS ultimo_mes_pagado
           FROM contracts_payments
           WHERE CAST(month_payment AS UNSIGNED) BETWEEN 1 AND 12
           GROUP BY contract_id
         ) latest ON latest.contract_id = cc.id
         WHERE cc.status = 1 AND cc.active = 'A' AND c.status = 1
       ) overdue_periods
       WHERE meses_atraso ${condition}`
    );
    res.json({ clienteIds: rows.map(row => Number(row.customer_id)) });
  } catch (err) {
    console.error('Error fetching overdue customers:', err);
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
    const [roles] = await db.query(
      `SELECT r.*, (SELECT COUNT(*) FROM users u WHERE u.role_id = r.id) AS users_count
       FROM roles r ORDER BY r.id`
    );
    res.json(roles);
  } catch (err) {
    console.error('Error fetching roles:', err);
    res.status(500).json({ error: err.message });
  }
});

router.get('/groups', async (req, res) => {
  try {
    const db = req.app.locals.db;
    const [groups] = await db.query(
      `SELECT g.id, g.name, (SELECT COUNT(*) FROM users_groups ug WHERE ug.group_id = g.id) AS users_count
       FROM auth_group g ORDER BY g.id`
    );
    res.json(groups);
  } catch (err) {
    console.error('Error fetching groups:', err);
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

function paymentFields(body) {
  const months = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  const paymentWays = { Efectivo: 'E', Transferencia: 'T', 'Depósito': 'D', Tarjeta: 'C' };
  const monthNumber = months.indexOf(body.mes) + 1;
  const paymentDate = String(body.fechaPago || '');
  return {
    contract_id: Number(body.contratoId),
    amount: Number(body.monto),
    discount: Number(body.descuento || 0),
    require_tax: body.incluirIva ? 1 : 0,
    date_payment: paymentDate.slice(0, 10),
    time_payment: paymentDate.includes('T') ? paymentDate.slice(11, 19) || '00:00:00' : '00:00:00',
    month_payment: String(monthNumber || Number(body.mes) || 0).padStart(2, '0'),
    pay_way: paymentWays[body.formaPago] || String(body.formaPago || 'E').slice(0, 1).toUpperCase(),
    observation: body.observaciones || '',
    year_payment: String(body.anio || paymentDate.slice(0, 4)).slice(0, 4),
  };
}

router.post('/pagos', async (req, res) => {
  try {
    const db = req.app.locals.db;
    const payment = paymentFields(req.body);
    if (!payment.contract_id || !payment.date_payment || !payment.year_payment || Number.isNaN(payment.amount)) {
      return res.status(400).json({ error: 'Faltan datos requeridos del pago.' });
    }
    const folio = `S${Date.now()}`;
    const [result] = await db.query(
      `INSERT INTO contracts_payments (folio, amount, discount, require_tax, date_payment, time_payment, month_payment, pay_way, observation, status, contract_id, year_payment)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      [folio, payment.amount, payment.discount, payment.require_tax, payment.date_payment, payment.time_payment, payment.month_payment, payment.pay_way, payment.observation, payment.contract_id, payment.year_payment]
    );
    res.status(201).json({ success: true, id: result.insertId });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/pagos/lote', async (req, res) => {
  const requestedPayments = req.body?.pagos;
  if (!Array.isArray(requestedPayments) || requestedPayments.length < 2 || requestedPayments.length > 240) {
    return res.status(400).json({ error: 'Selecciona al menos dos periodos y no más de 240.' });
  }

  const payments = requestedPayments.map(paymentFields);
  const contractIds = new Set(payments.map(payment => payment.contract_id));
  const periods = payments.map(payment => `${payment.year_payment}-${payment.month_payment}`);
  if (contractIds.size !== 1 || payments.some(payment =>
    !Number.isInteger(payment.contract_id) || payment.contract_id <= 0
    || !/^\d{4}-\d{2}-\d{2}$/.test(payment.date_payment)
    || !Number.isFinite(payment.amount) || payment.amount <= 0
    || !Number.isInteger(Number(payment.year_payment))
    || Number(payment.year_payment) < 2000
    || Number(payment.month_payment) < 1 || Number(payment.month_payment) > 12
  ) || new Set(periods).size !== periods.length) {
    return res.status(400).json({ error: 'Los periodos o datos de los pagos no son válidos.' });
  }

  let connection;
  let transactionStarted = false;
  try {
    connection = await req.app.locals.db.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;
    const [contracts] = await connection.query(
      "SELECT id FROM customers_contracts WHERE id = ? AND status = 1 AND active = 'A' FOR UPDATE",
      [payments[0].contract_id]
    );
    if (!contracts.length) {
      await connection.rollback();
      transactionStarted = false;
      return res.status(404).json({ error: 'El contrato ya no está activo.' });
    }

    const ids = [];

    for (const [index, payment] of payments.entries()) {
      const [existing] = await connection.query(
        'SELECT id FROM contracts_payments WHERE contract_id = ? AND month_payment = ? AND year_payment = ? LIMIT 1',
        [payment.contract_id, payment.month_payment, payment.year_payment]
      );
      if (existing.length) {
        await connection.rollback();
        transactionStarted = false;
        return res.status(409).json({ error: `Ya existe un pago para ${payment.month_payment}/${payment.year_payment}.` });
      }

      const folio = `S${Date.now()}-${index + 1}`;
      const [result] = await connection.query(
        `INSERT INTO contracts_payments (folio, amount, discount, require_tax, date_payment, time_payment, month_payment, pay_way, observation, status, contract_id, year_payment)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        [folio, payment.amount, payment.discount, payment.require_tax, payment.date_payment, payment.time_payment, payment.month_payment, payment.pay_way, payment.observation, payment.contract_id, payment.year_payment]
      );
      ids.push(Number(result.insertId));
    }

    await connection.commit();
    transactionStarted = false;
    res.status(201).json({ success: true, ids });
  } catch (err) {
    if (transactionStarted) await connection.rollback().catch(() => {});
    console.error('Error creating batch payments:', err);
    res.status(500).json({ error: err.message });
  } finally {
    connection?.release();
  }
});

router.put('/pagos/:id', async (req, res) => {
  try {
    const db = req.app.locals.db;
    const payment = paymentFields(req.body);
    const columns = {
      contratoId: ['contract_id', payment.contract_id],
      monto: ['amount', payment.amount],
      descuento: ['discount', payment.discount],
      incluirIva: ['require_tax', payment.require_tax],
      fechaPago: ['date_payment', payment.date_payment],
      mes: ['month_payment', payment.month_payment],
      anio: ['year_payment', payment.year_payment],
      formaPago: ['pay_way', payment.pay_way],
      observaciones: ['observation', payment.observation],
    };
    const updates = Object.entries(columns).filter(([key]) => Object.hasOwn(req.body, key));
    if (updates.length === 0) return res.status(400).json({ error: 'No hay campos para actualizar.' });
    await db.query(`UPDATE contracts_payments SET ${updates.map(([, [column]]) => `${column} = ?`).join(', ')} WHERE id = ?`, [
      ...updates.map(([, [, value]]) => value), req.params.id,
    ]);
    res.json({ success: true, message: 'Pago actualizado' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// === ENDPOINTS DE CREACION Y EDICION DE CATALOGOS ===

router.post('/antenas', async (req, res) => {
  try {
    const { nombre, numeroAntena, descripcion, activo } = req.body;
    const [result] = await req.app.locals.db.query(
      'INSERT INTO antennas (name, number, description, active, status) VALUES (?, ?, ?, ?, 1)',
      [nombre || '', numeroAntena || '', descripcion || '', activo ? 1 : 0]
    );
    res.status(201).json({ success: true, id: result.insertId });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/antenas/:id', async (req, res) => {
  try {
    const fields = { nombre: 'name', numeroAntena: 'number', descripcion: 'description', activo: 'active' };
    const updates = Object.entries(fields).filter(([key]) => Object.hasOwn(req.body, key));
    if (!updates.length) return res.status(400).json({ error: 'No hay campos para actualizar.' });
    await req.app.locals.db.query(
      `UPDATE antennas SET ${updates.map(([, column]) => `${column} = ?`).join(', ')} WHERE id = ?`,
      [...updates.map(([key]) => key === 'activo' ? (req.body[key] ? 1 : 0) : req.body[key] ?? ''), req.params.id]
    );
    res.json({ success: true, message: 'Antena actualizada' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/sectoriales', async (req, res) => {
  try {
    const { antenaId, nombre, activo } = req.body;
    const [result] = await req.app.locals.db.query(
      'INSERT INTO antennas_sectorials (name, active, status, antenna_id) VALUES (?, ?, 1, ?)',
      [nombre || '', activo ? 1 : 0, antenaId]
    );
    res.status(201).json({ success: true, id: result.insertId });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/sectoriales/:id', async (req, res) => {
  try {
    const fields = { antenaId: 'antenna_id', nombre: 'name', activo: 'active' };
    const updates = Object.entries(fields).filter(([key]) => Object.hasOwn(req.body, key));
    if (!updates.length) return res.status(400).json({ error: 'No hay campos para actualizar.' });
    await req.app.locals.db.query(
      `UPDATE antennas_sectorials SET ${updates.map(([, column]) => `${column} = ?`).join(', ')} WHERE id = ?`,
      [...updates.map(([key]) => key === 'activo' ? (req.body[key] ? 1 : 0) : req.body[key] ?? ''), req.params.id]
    );
    res.json({ success: true, message: 'Sectorial actualizada' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/servicios', async (req, res) => {
  try {
    const { nombre, descripcion, precio, activo } = req.body;
    const [result] = await req.app.locals.db.query(
      'INSERT INTO services (name, description, price, active, status) VALUES (?, ?, ?, ?, 1)',
      [nombre || '', descripcion || '', Number(precio) || 0, activo ? 1 : 0]
    );
    res.status(201).json({ success: true, id: result.insertId });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/servicios/:id', async (req, res) => {
  try {
    const fields = { nombre: 'name', descripcion: 'description', precio: 'price', activo: 'active' };
    const updates = Object.entries(fields).filter(([key]) => Object.hasOwn(req.body, key));
    if (!updates.length) return res.status(400).json({ error: 'No hay campos para actualizar.' });
    await req.app.locals.db.query(
      `UPDATE services SET ${updates.map(([, column]) => `${column} = ?`).join(', ')} WHERE id = ?`,
      [...updates.map(([key]) => key === 'activo' ? (req.body[key] ? 1 : 0) : key === 'precio' ? (Number(req.body[key]) || 0) : req.body[key] ?? ''), req.params.id]
    );
    res.json({ success: true, message: 'Servicio actualizado' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// === ENDPOINTS DE ELIMINACION ===

for (const [resource, table] of Object.entries({ antenas: 'antennas', sectoriales: 'antennas_sectorials', servicios: 'services' })) {
  router.delete(`/${resource}/:id`, async (req, res) => {
    try {
      await req.app.locals.db.query(`DELETE FROM ${table} WHERE id = ?`, [req.params.id]);
      res.json({ success: true, message: 'Registro eliminado' });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });
}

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
    const {
      nombre, apellidos, direccion, comunidad, telefono, esCliente, activo,
      referencia, latitud, longitud, fotoCasaUrl, reciboUrl, ineFrenteUrl, ineReversoUrl,
    } = req.body;
    const isCust = esCliente ? 1 : 0;
    const isAct = activo ? 1 : 0;
    
    // Generar fechas para created y modified ya que la BD lo requiere
    const now = new Date().toISOString().slice(0, 19).replace('T', ' ');

    const [result] = await db.query(
      `INSERT INTO customers (first_name, last_name, address, city, house_reference, phone, is_customer, active, status, created, modified, latitude, longitude, photo, bill, ine1, ine2)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        nombre || '', 
        apellidos || '', 
        direccion || '', 
        comunidad || '', 
        referencia || '',
        telefono || '', 
        isCust, 
        isAct, 
        1, 
        now, 
        now,
        latitud ?? '',
        longitud ?? '',
        fotoCasaUrl ?? '',
        reciboUrl ?? '',
        ineFrenteUrl ?? '',
        ineReversoUrl ?? '',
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
    const fields = {
      nombre: 'first_name',
      apellidos: 'last_name',
      direccion: 'address',
      comunidad: 'city',
      referencia: 'house_reference',
      telefono: 'phone',
      esCliente: 'is_customer',
      activo: 'active',
      latitud: 'latitude',
      longitud: 'longitude',
      fotoCasaUrl: 'photo',
      reciboUrl: 'bill',
      ineFrenteUrl: 'ine1',
      ineReversoUrl: 'ine2',
    };
    const updates = Object.entries(fields)
      .filter(([key]) => Object.hasOwn(req.body, key))
      .map(([key, column]) => [column, req.body[key]]);
    if (updates.length === 0) {
      return res.status(400).json({ error: 'No hay campos para actualizar.' });
    }

    const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
    const assignments = updates.map(([column]) => `${column} = ?`);
    assignments.push('modified = ?');
    await db.query(`UPDATE customers SET ${assignments.join(', ')} WHERE id = ?`, [
      ...updates.map(([column, value]) => ['is_customer', 'active'].includes(column) ? (value ? 1 : 0) : value ?? ''),
      now,
      id,
    ]);
    res.json({ success: true, message: 'Cliente actualizado' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/contratos', async (req, res) => {
  try {
    const db = req.app.locals.db;
    const { clienteId, servicioId, sectorialId, fechaInicio, fechaFin, status } = req.body;
    
    let contractStatus = 1;
    let contractActive = 'A';
    if (status === 'Suspendido') { contractStatus = 0; contractActive = 'S'; }
    else if (status === 'Cancelado') { contractStatus = 2; contractActive = 'C'; }

    const [result] = await db.query(
      `INSERT INTO customers_contracts (customer_id, service_id, sectorial_id, date_initial, date_end, status, active, antenna_no, contract_no)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [clienteId, servicioId, sectorialId, fechaInicio, fechaFin || null, contractStatus, contractActive, '', String(Date.now()).slice(-6)]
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
    let contractActive = 'A';
    if (status === 'Suspendido') { contractStatus = 0; contractActive = 'S'; }
    else if (status === 'Cancelado') { contractStatus = 2; contractActive = 'C'; }

    await db.query(
      `UPDATE customers_contracts SET customer_id=?, service_id=?, sectorial_id=?, date_initial=?, date_end=?, status=?, active=? WHERE id=?`,
      [clienteId, servicioId, sectorialId, fechaInicio, fechaFin || null, contractStatus, contractActive, id]
    );
    res.json({ success: true, message: 'Contrato actualizado' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/contratos/:id/asignacion-red', async (req, res) => {
  try {
    const db = req.app.locals.db;
    const contractId = Number(req.params.id);
    const antennaId = Number(req.body.antennaId);
    const sectorialId = Number(req.body.sectorialId);
    if (!contractId || !antennaId || !sectorialId) {
      return res.status(400).json({ error: 'Contrato, antena y sectorial son requeridos.' });
    }

    const [contracts] = await db.query(
      'SELECT id FROM customers_contracts WHERE id = ? AND status = 1',
      [contractId]
    );
    if (!contracts.length) return res.status(404).json({ error: 'No se encontró un contrato activo.' });

    const [sectorials] = await db.query(
      'SELECT id FROM antennas_sectorials WHERE id = ? AND antenna_id = ? AND active = 1',
      [sectorialId, antennaId]
    );
    if (!sectorials.length) return res.status(400).json({ error: 'La sectorial no pertenece a la antena seleccionada.' });

    await db.query('UPDATE customers_contracts SET sectorial_id = ? WHERE id = ?', [sectorialId, contractId]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;




