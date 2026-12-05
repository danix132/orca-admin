const assert = require('node:assert/strict');
const test = require('node:test');
const router = require('../routes/data');

const handlers = new Map(
  router.stack
    .filter((layer) => layer.route?.methods.get)
    .map((layer) => [layer.route.path, layer.route.stack[0].handle])
);
const putHandlers = new Map(
  router.stack
    .filter((layer) => layer.route?.methods.put)
    .map((layer) => [layer.route.path, layer.route.stack[0].handle])
);
const postHandlers = new Map(
  router.stack
    .filter((layer) => layer.route?.methods.post)
    .map((layer) => [layer.route.path, layer.route.stack[0].handle])
);
const deleteHandlers = new Map(
  router.stack
    .filter((layer) => layer.route?.methods.delete)
    .map((layer) => [layer.route.path, layer.route.stack[0].handle])
);

function response() {
  return {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    set(headers) { this.headers = headers; return this; },
    json(body) { this.body = body; return this; },
  };
}

function request(query, db, body = {}, id = '12') {
  return { query, body, params: { id }, app: { locals: { db } } };
}

test('dashboard customer map returns one point per contract with valid coordinates and the active tower', async () => {
  let querySql;
  const db = {
    async query(sql) {
      querySql = sql;
      return [[
        { contratoId: '7', clienteId: '12', clienteNombre: 'Cliente Mapa', latitud: '26.08', longitud: '-108.76', torreId: '4', torreNombre: 'Torre Norte' },
        { contratoId: '8', clienteId: '12', clienteNombre: 'Cliente Mapa', latitud: '26.09', longitud: '-108.77', torreId: '0', torreNombre: '' },
        { contratoId: '0', clienteId: '13', clienteNombre: 'Coordenadas inválidas', latitud: '91', longitud: '0', torreId: '0', torreNombre: '' },
      ], []];
    },
  };
  const res = response();

  await handlers.get('/dashboard/clientes-mapa')(request({}, db), res);

  assert.equal(res.statusCode, 200);
  assert.match(querySql, /FROM customers_contracts cc\s+JOIN customers c ON c\.id = cc\.customer_id/);
  assert.match(querySql, /IF\(cc\.status = 1 AND cc\.active = 'A', COALESCE\(a\.id, 0\), 0\)/);
  assert.match(querySql, /LEFT JOIN antennas_sectorials ans ON ans\.id = cc\.sectorial_id/);
  assert.match(querySql, /NOT EXISTS \(SELECT 1 FROM customers_contracts cc3 WHERE cc3\.customer_id = c\.id\)/);
  assert.deepEqual(res.body.data, [
    { contratoId: 7, clienteId: 12, clienteNombre: 'Cliente Mapa', latitud: 26.08, longitud: -108.76, torreId: 4, torreNombre: 'Torre Norte' },
    { contratoId: 8, clienteId: 12, clienteNombre: 'Cliente Mapa', latitud: 26.09, longitud: -108.77, torreId: 0, torreNombre: 'Sin torre' },
  ]);
});

test('dashboard counts customers with current active and suspended contracts', async () => {
  const queries = [];
  let paymentParams;
  const db = {
    async query(sql, params) {
      queries.push(sql);
      if (/COUNT\(DISTINCT c\.id\)/.test(sql)) return [[{ count: 626 }], []];
      if (/COUNT\(DISTINCT customer_id\)/.test(sql)) return [[{ count: 67 }], []];
      if (/SUM\(amount\) as monto_dia/.test(sql)) {
        paymentParams = params;
        return [[{ monto_dia: 3350, descuento_dia: 0, iva_dia: 0 }], []];
      }
      if (/FROM customers_contracts cc\s+JOIN customers c ON c\.id = cc\.customer_id\s+WHERE c\.status = 1 AND cc\.status = 1 AND cc\.active = 'A'\s+AND \(cc\.photo IS NULL OR cc\.photo = ''\)/.test(sql)) return [[{ count: 140 }], []];
      if (/pendiente_total/.test(sql)) {
        return [[{ al_corriente: 0, atraso1: 0, atraso2: 0, atraso3: 0, pendiente_total: 0 }], []];
      }
      assert.fail(`Unexpected dashboard query: ${sql}`);
    },
  };
  const res = response();

  await handlers.get('/dashboard/resumen')(request({ fecha: '2026-10-02' }, db), res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.clientesActivos, 626);
  assert.equal(res.body.clientesSuspendidos, 67);
  assert.equal(res.body.clientesConContrato, 693);
  assert.equal(res.body.pendientesFotografia, 140);
  assert.match(queries[0], /cc\.status = 1 AND cc\.active = 'A'/);
  assert.match(queries[0], /cc\.status = 1 AND cc\.active = 'A'/);
  assert.match(queries[0], /c\.status = 1/);
  assert.match(queries[1], /status = 1 AND active = 'S'/);
  assert.match(queries[2], /date_payment = COALESCE\(\?, CURDATE\(\)\)/);
  assert.deepEqual(paymentParams, ['2026-10-02']);
  assert.match(queries[3], /cc\.photo = ''/);
  assert.match(queries[3], /cc\.active = 'A'/);
  assert.match(queries[4], /cc\.active = 'A'/);
  assert.match(queries[4], /MAX\(GREATEST\(\s*0,/);
  assert.match(queries[4], /DAY\(CURDATE\(\)\) > 5/);
  assert.match(queries[4], /GROUP BY cc\.customer_id/);
});

test('dashboard overdue customer list uses the selected current-contract bucket', async () => {
  let querySql;
  const db = { async query(sql) { querySql = sql; return [[{ customer_id: '14' }, { customer_id: 27 }], []]; } };
  const res = response();

  await handlers.get('/dashboard/clientes-atraso')(request({ nivel: '1-mes' }, db), res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.clienteIds, [14, 27]);
  assert.match(querySql, /cc\.status = 1 AND cc\.active = 'A' AND c\.status = 1/);
  assert.match(querySql, /MAX\(GREATEST\(\s*0,/);
  assert.match(querySql, /DAY\(CURDATE\(\)\) > 5/);
  assert.match(querySql, /GROUP BY cc\.customer_id/);
  assert.match(querySql, /WHERE meses_atraso = 1/);
});

test('dashboard overdue customer links use exclusive current-client buckets', async () => {
  const levels = [
    ['al-corriente', /WHERE meses_atraso <= 0/],
    ['1-mes', /WHERE meses_atraso = 1/],
    ['2-meses', /WHERE meses_atraso = 2/],
    ['3-mas', /WHERE meses_atraso >= 3/],
  ];

  for (const [nivel, bucket] of levels) {
    let querySql;
    const db = { async query(sql) { querySql = sql; return [[], []]; } };
    const res = response();

    await handlers.get('/dashboard/clientes-atraso')(request({ nivel }, db), res);

    assert.equal(res.statusCode, 200);
    assert.match(querySql, /GROUP BY cc\.customer_id/);
    assert.match(querySql, bucket);
  }
});

test('dashboard overdue customer list rejects unsupported buckets', async () => {
  let queryCount = 0;
  const db = { async query() { queryCount += 1; return [[], []]; } };
  const res = response();

  await handlers.get('/dashboard/clientes-atraso')(request({ nivel: 'all' }, db), res);

  assert.equal(res.statusCode, 400);
  assert.equal(queryCount, 0);
});

test('payments applies date, name, month and year filters before limiting results', async () => {
  let querySql;
  let queryParams;
  let responseHeaders;
  const db = { async query(sql, params) { querySql = sql; queryParams = params; return [[], []]; } };
  const res = response();
  res.set = headers => { responseHeaders = headers; return res; };

  await handlers.get('/pagos')(request({
    fechaInicio: '2026-10-02',
    fechaFin: '2026-10-09',
    nombre: 'Ana_%',
    mes: 'Octubre',
    anio: '2026',
  }, db), res);

  assert.equal(res.statusCode, 200);
  assert.match(querySql, /cp\.date_payment >= \?/);
  assert.match(querySql, /cp\.date_payment < DATE_ADD\(\?, INTERVAL 1 DAY\)/);
  assert.match(querySql, /CONCAT_WS\(' ', c\.first_name, c\.last_name\) LIKE \?/);
  assert.match(querySql, /CAST\(cp\.month_payment AS UNSIGNED\) = \?/);
  assert.match(querySql, /CAST\(cp\.year_payment AS UNSIGNED\) = \?/);
  assert.match(querySql, /WHERE[\s\S]*ORDER BY cp\.date_payment DESC/);
  assert.doesNotMatch(querySql, /LIMIT 1500/);
  assert.deepEqual(queryParams, ['2026-10-02', '2026-10-09', '%Ana\\_\\%%', 10, 2026]);
  assert.equal(responseHeaders['Cache-Control'], 'no-store, no-cache, must-revalidate, proxy-revalidate');
});

test('payments name filter matches every full-name term independently', async () => {
  let querySql;
  let queryParams;
  const db = { async query(sql, params) { querySql = sql; queryParams = params; return [[], []]; } };
  const res = response();

  await handlers.get('/pagos')(request({ nombre: ' Rosario Torres  Zayas ' }, db), res);

  assert.equal(res.statusCode, 200);
  assert.equal((querySql.match(/CONCAT_WS\(' ', c\.first_name, c\.last_name\) LIKE \?/g) || []).length, 3);
  assert.deepEqual(queryParams, ['%Rosario%', '%Torres%', '%Zayas%']);
});

test('unfiltered payments keeps the recent-list limit', async () => {
  let querySql;
  const db = { async query(sql) { querySql = sql; return [[], []]; } };
  const res = response();

  await handlers.get('/pagos')(request({}, db), res);

  assert.equal(res.statusCode, 200);
  assert.match(querySql, /LIMIT 1500/);
});

test('payments rejects invalid date range and month without querying the database', async () => {
  let queryCount = 0;
  const db = { async query() { queryCount += 1; return [[], []]; } };

  for (const query of [
    { fechaInicio: '2026-02-30' },
    { fechaInicio: '2026-10-10', fechaFin: '2026-10-01' },
    { mes: 'No es un mes' },
  ]) {
    const res = response();
    await handlers.get('/pagos')(request(query, db), res);
    assert.equal(res.statusCode, 400);
  }

  assert.equal(queryCount, 0);
});

test('monthly income groups payment methods and annual totals', async () => {
  const rows = [
    { mes: '10', anio: '2026', formaPago: 'E', totalPagos: '2', ingresosBrutos: '200', iva: '0', ingresosNetos: '180' },
    { mes: '10', anio: '2026', formaPago: 'C', totalPagos: '1', ingresosBrutos: '100', iva: '16', ingresosNetos: '116' },
  ];
  let queryParams;
  let querySql;
  const db = { async query(sql, params) { querySql = sql; queryParams = params; return [rows, []]; } };
  const res = response();

  await handlers.get('/reportes/ingresos-mes')(request({ anio: '2026' }, db), res);

  assert.equal(res.statusCode, 200);
  assert.match(querySql, /COALESCE\(discount, 0\)/);
  assert.deepEqual(queryParams, ['2026']);
  assert.equal(res.body.data.length, 1);
  assert.equal(res.body.data[0].ingresosPorForma.Efectivo, 180);
  assert.equal(res.body.data[0].ingresosPorForma.Tarjeta, 116);
  assert.equal(res.body.resumen.totalPagos, 3);
  assert.equal(res.body.resumen.ingresosBrutos, 300);
  assert.equal(res.body.resumen.totalAnual, 296);
});

test('monthly income binds month, year and payment method filters', async () => {
  let querySql;
  let queryParams;
  const db = { async query(sql, params) { querySql = sql; queryParams = params; return [[], []]; } };
  const res = response();

  await handlers.get('/reportes/ingresos-mes')(
    request({ mes: 'Febrero', anio: '2025', formaPago: 'Tarjeta' }, db),
    res
  );

  assert.equal(res.statusCode, 200);
  assert.deepEqual(queryParams, ['02', '2025', 'C']);
  assert.match(querySql, /month_payment = \?/);
  assert.match(querySql, /year_payment = \?/);
  assert.match(querySql, /pay_way = \?/);
});

test('monthly income keeps matching months separate across all years', async () => {
  const rows = [
    { mes: '2', anio: '2025', formaPago: 'E', totalPagos: '1', ingresosBrutos: '100', iva: '0', ingresosNetos: '100' },
    { mes: '2', anio: '2026', formaPago: 'E', totalPagos: '1', ingresosBrutos: '200', iva: '0', ingresosNetos: '200' },
  ];
  let querySql;
  let queryParams;
  const db = { async query(sql, params) { querySql = sql; queryParams = params; return [rows, []]; } };
  const res = response();

  await handlers.get('/reportes/ingresos-mes')(request({}, db), res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(queryParams, []);
  assert.doesNotMatch(querySql, /WHERE year_payment = \?/);
  assert.deepEqual(res.body.data.map(({ mes, anio }) => [mes, anio]), [['Febrero', 2025], ['Febrero', 2026]]);
});

test('payment report binds month, method, antenna and sectorial filters', async () => {
  let querySql;
  let queryParams;
  const db = {
    async query(sql, params) {
      querySql = sql;
      queryParams = params;
      return [[{ clienteId: '4', contratos: '1', totalPagos: '2', totalPagado: '500.50', adeudo: '100' }], []];
    },
  };
  const res = response();

  await handlers.get('/reportes/pagos-clientes')(
    request({ mes: 'Octubre', anio: '2026', formaPago: 'Tarjeta', antenaId: '2', sectorialId: '7' }, db),
    res
  );

  assert.equal(res.statusCode, 200);
  assert.deepEqual(queryParams, [2, 7, '10', '2026', 'C', 2, 7]);
  assert.match(querySql, /a2\.id = \?/);
  assert.match(querySql, /ans2\.id = \?/);
  assert.equal(res.body.data[0].clienteId, 4);
  assert.equal(res.body.data[0].totalPagos, 2);
  assert.equal(res.body.resumen.totalRecaudado, 500.5);
});

test('payment report filters debt status and recalculates the summary', async () => {
  const db = {
    async query() {
      return [[
        { clienteId: '4', contratos: '1', totalPagos: '2', totalPagado: '500.50', adeudo: '100' },
        { clienteId: '5', contratos: '1', totalPagos: '3', totalPagado: '900', adeudo: '0' },
      ], []];
    },
  };

  for (const [estatus, expectedId, expectedDebt] of [['adeudo', 4, 100], ['corriente', 5, 0]]) {
    const res = response();
    await handlers.get('/reportes/pagos-clientes')(request({ estatus }, db), res);

    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body.data.map(row => row.clienteId), [expectedId]);
    assert.equal(res.body.resumen.totalClientes, 1);
    assert.equal(res.body.resumen.totalAdeudos, expectedDebt);
    assert.equal(res.body.resumen.clientesConAdeudo, estatus === 'adeudo' ? 1 : 0);
  }
});

test('cutoff report returns active overdue contracts with customer and debt details', async () => {
  let querySql;
  const db = {
    async query(sql) {
      querySql = sql;
      return [[{
        contratoId: '18',
        clienteId: '4',
        clienteNombre: 'Cliente de prueba',
        sectorialId: '7',
        torreId: '2',
        comunidad: 'La comunidad',
        direccion: 'Calle 1',
        referencia: 'Casa azul junto a la tienda',
        telefono: '6620000000',
        numeroContrato: 'C-18',
        numeroAntena: '18.4',
        torreNombre: 'Antena',
        antenaSectorial: 'Antena - Sectorial',
        servicio: 'Servicio 300',
        mensualidad: '300',
        primerMesPendiente: '2026-09-01',
        mesesAtraso: '3',
        adeudo: '900',
      }], []];
    },
  };
  const res = response();

  await handlers.get('/reportes/corte-clientes')(request({}, db), res);

  assert.equal(res.statusCode, 200);
  assert.match(querySql, /cc\.status = 1 AND cc\.active = 'A' AND c\.status = 1/);
  assert.match(querySql, /WHERE overdue_contracts\.mesesAtraso >= 1/);
  assert.match(querySql, /DAY\(CURDATE\(\)\) > 5/);
  assert.match(querySql, /overdue_contracts\.mesesAtraso \* overdue_contracts\.mensualidad/);
  assert.match(querySql, /COALESCE\(cc\.house_reference, ''\) AS referencia/);
  assert.match(querySql, /AS primerMesPendiente/);
  assert.match(querySql, /INTERVAL 1 MONTH/);
  assert.equal(res.body.data[0].contratoId, 18);
  assert.equal(res.body.data[0].mesesAtraso, 3);
  assert.equal(res.body.data[0].sectorialId, 7);
  assert.equal(res.body.data[0].torreId, 2);
  assert.equal(res.body.data[0].torreNombre, 'Antena');
  assert.deepEqual(res.body.data[0].mesesPendientes, ['sep', 'oct', 'nov']);
  assert.equal(res.body.data[0].adeudo, 900);
  assert.equal(res.body.data[0].comunidad, 'La comunidad');
  assert.equal(res.body.data[0].referencia, 'Casa azul junto a la tienda');
});

test('client creation persists the house reference', async () => {
  let querySql;
  let queryParams;
  const db = { async query(sql, params) { querySql = sql; queryParams = params; return [{ insertId: 42 }, []]; } };
  const res = response();

  await postHandlers.get('/clientes')(
    request({}, db, { nombre: 'Ana', apellidos: 'Prueba', referencia: 'Casa azul junto a la tienda' }),
    res
  );

  assert.equal(res.statusCode, 200);
  assert.match(querySql, /house_reference/);
  assert.ok(queryParams.includes('Casa azul junto a la tienda'));
  assert.equal(res.body.id, 42);
});

test('client updates can change the house reference', async () => {
  let querySql;
  let queryParams;
  const db = { async query(sql, params) { querySql = sql; queryParams = params; return [{ affectedRows: 1 }, []]; } };
  const res = response();

  await putHandlers.get('/clientes/:id')(
    request({}, db, { referencia: 'Casa verde frente al parque' }),
    res
  );

  assert.equal(res.statusCode, 200);
  assert.match(querySql, /house_reference = \?/);
  assert.equal(queryParams[0], 'Casa verde frente al parque');
});

test('cutoff report labels pending months with years when the sequence crosses December', async () => {
  const db = {
    async query() {
      return [[{
        contratoId: '19',
        clienteId: '5',
        torreNombre: 'Torre',
        primerMesPendiente: '2025-12-01',
        mesesAtraso: '3',
      }], []];
    },
  };
  const res = response();

  await handlers.get('/reportes/corte-clientes')(request({}, db), res);

  assert.deepEqual(res.body.data[0].mesesPendientes, ['dic 2025', 'ene 2026', 'feb 2026']);
});

test('cutoff order returns the shared sectorial sequence from MySQL', async () => {
  let queryParams;
  const db = { async query(_sql, params) { queryParams = params; return [[{ setting_value: '[8,3,8]' }], []]; } };
  const res = response();

  await handlers.get('/reportes/corte-clientes/orden')(request({}, db), res);

  assert.deepEqual(queryParams, ['corte_clientes_orden_sectoriales']);
  assert.deepEqual(res.body.ordenSectoriales, [8, 3]);
});

test('cutoff order starts empty when the shared settings table has not been created', async () => {
  const db = { async query() { throw Object.assign(new Error('missing table'), { code: 'ER_NO_SUCH_TABLE' }); } };
  const res = response();

  await handlers.get('/reportes/corte-clientes/orden')(request({}, db), res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.ordenSectoriales, []);
});

test('cutoff order saves a unique positive sectorial sequence in the shared settings table', async () => {
  const calls = [];
  const db = { async query(sql, params) { calls.push({ sql, params }); return [{ affectedRows: 1 }, []]; } };
  const res = response();

  await putHandlers.get('/reportes/corte-clientes/orden')(
    request({}, db, { ordenSectoriales: [8, 3] }),
    res
  );

  assert.equal(res.statusCode, 200);
  assert.match(calls[0].sql, /CREATE TABLE IF NOT EXISTS app_report_settings/);
  assert.match(calls[1].sql, /ON DUPLICATE KEY UPDATE/);
  assert.deepEqual(calls[1].params, ['corte_clientes_orden_sectoriales', '[8,3]']);
  assert.deepEqual(res.body.ordenSectoriales, [8, 3]);
});

test('cutoff order rejects invalid or duplicate sectorial identifiers', async () => {
  let queryCount = 0;
  const db = { async query() { queryCount += 1; return [[], []]; } };
  const res = response();

  await putHandlers.get('/reportes/corte-clientes/orden')(
    request({}, db, { ordenSectoriales: [8, 0, 8] }),
    res
  );

  assert.equal(res.statusCode, 400);
  assert.equal(queryCount, 0);
});

test('pending payment periods include each unpaid month through the current month', async () => {
  let queryParams;
  const db = {
    async query(_sql, params) {
      queryParams = params;
      return [[{ primerMesPendiente: '2026-09-01', mesActual: '2026-10-01' }], []];
    },
  };
  const res = response();

  await handlers.get('/pagos/contratos/:id/periodos-pendientes')(request({}, db), res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(queryParams, ['12']);
  assert.deepEqual(res.body.periodosPendientes, [
    { mes: 'Septiembre', anio: 2026 },
    { mes: 'Octubre', anio: 2026 },
  ]);
});

test('batch payments commit one row per selected month in a single transaction', async () => {
  const calls = [];
  let nextId = 40;
  const connection = {
    async beginTransaction() { calls.push({ type: 'begin' }); },
    async query(sql, params) {
      calls.push({ type: 'query', sql, params });
      if (/SELECT id FROM customers_contracts/.test(sql)) return [[{ id: 12 }], []];
      if (/SELECT id FROM contracts_payments/.test(sql)) return [[], []];
      return [{ insertId: nextId++ }, []];
    },
    async commit() { calls.push({ type: 'commit' }); },
    async rollback() { calls.push({ type: 'rollback' }); },
    release() { calls.push({ type: 'release' }); },
  };
  const db = { async getConnection() { return connection; } };
  const pagoBase = {
    contratoId: 12,
    fechaPago: '2026-10-06T12:30:00',
    formaPago: 'Efectivo',
    incluirIva: false,
    monto: 300,
    descuento: 0,
    observaciones: '',
  };
  const res = response();

  await postHandlers.get('/pagos/lote')(request({}, db, {
    pagos: [
      { ...pagoBase, mes: 'Septiembre', anio: 2026 },
      { ...pagoBase, mes: 'Octubre', anio: 2026 },
    ],
  }), res);

  assert.equal(res.statusCode, 201);
  assert.deepEqual(res.body.ids, [40, 41]);
  assert.equal(calls[0].type, 'begin');
  assert.equal(calls.filter(call => call.type === 'query').length, 5);
  assert.match(calls[1].sql, /FOR UPDATE/);
  assert.deepEqual(calls[3].params.slice(6, 7), ['09']);
  assert.deepEqual(calls[5].params.slice(6, 7), ['10']);
  assert.equal(calls[6].type, 'commit');
  assert.equal(calls[7].type, 'release');
});

test('batch payments reject repeated periods before opening a transaction', async () => {
  let connectionRequested = false;
  const db = { async getConnection() { connectionRequested = true; throw new Error('unexpected'); } };
  const pago = { contratoId: 12, fechaPago: '2026-10-06', formaPago: 'Efectivo', monto: 300, mes: 'Octubre', anio: 2026 };
  const res = response();

  await postHandlers.get('/pagos/lote')(request({}, db, { pagos: [pago, pago] }), res);

  assert.equal(res.statusCode, 400);
  assert.equal(connectionRequested, false);
});

test('batch payments roll back the whole selection when a period is already registered', async () => {
  const calls = [];
  const connection = {
    async beginTransaction() { calls.push('begin'); },
    async query(sql) {
      calls.push(sql);
      if (/SELECT id FROM customers_contracts/.test(sql)) return [[{ id: 12 }], []];
      if (/SELECT id FROM contracts_payments/.test(sql)) return [[{ id: 91 }], []];
      return [{ insertId: 40 }, []];
    },
    async commit() { calls.push('commit'); },
    async rollback() { calls.push('rollback'); },
    release() { calls.push('release'); },
  };
  const db = { async getConnection() { return connection; } };
  const pago = { contratoId: 12, fechaPago: '2026-10-06', formaPago: 'Efectivo', monto: 300, mes: 'Octubre', anio: 2026 };
  const res = response();

  await postHandlers.get('/pagos/lote')(request({}, db, { pagos: [pago, { ...pago, mes: 'Noviembre' }] }), res);

  assert.equal(res.statusCode, 409);
  assert.equal(calls.filter(call => typeof call === 'string' && call.startsWith('INSERT INTO')).length, 0);
  assert.ok(calls.includes('rollback'));
  assert.equal(calls.at(-1), 'release');
});

test('network assignment updates only an active contract with a matching sectorial', async () => {
  const calls = [];
  const answers = [
    [[{ id: 12 }], []],
    [[{ id: 8 }], []],
    [{ affectedRows: 1 }, []],
  ];
  const db = { async query(sql, params) { calls.push({ sql, params }); return answers.shift(); } };
  const res = response();

  await putHandlers.get('/contratos/:id/asignacion-red')(request({}, db, { antennaId: 3, sectorialId: 8 }), res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(calls[2].params, [8, 12]);
  assert.match(calls[2].sql, /SET sectorial_id = \?/);
  assert.doesNotMatch(calls[2].sql, /service_id|date_initial|status/);
});

test('network assignment rejects a sectorial owned by another antenna before update', async () => {
  const calls = [];
  const answers = [[[{ id: 12 }], []], [[], []]];
  const db = { async query(sql, params) { calls.push({ sql, params }); return answers.shift(); } };
  const res = response();

  await putHandlers.get('/contratos/:id/asignacion-red')(request({}, db, { antennaId: 3, sectorialId: 8 }), res);

  assert.equal(res.statusCode, 400);
  assert.equal(calls.length, 2);
});

test('network reassignment moves multiple contracts atomically', async () => {
  const calls = [];
  const connection = {
    async beginTransaction() { calls.push({ type: 'begin' }); },
    async query(sql, params) {
      calls.push({ type: 'query', sql, params });
      if (/SELECT ans\.id/.test(sql)) return [[{ id: 8 }], []];
      if (/SELECT id FROM customers_contracts/.test(sql)) return [[{ id: 11 }, { id: 12 }], []];
      return [{ affectedRows: 2 }, []];
    },
    async commit() { calls.push({ type: 'commit' }); },
    async rollback() { calls.push({ type: 'rollback' }); },
    release() { calls.push({ type: 'release' }); },
  };
  const db = { async getConnection() { return connection; } };
  const res = response();

  await putHandlers.get('/contratos/reasignacion-red/lote')(
    request({}, db, { contractIds: [11, 12], antennaId: 3, sectorialId: 8 }),
    res
  );

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.reasignados, 2);
  const update = calls.find(call => call.type === 'query' && /UPDATE customers_contracts/.test(call.sql));
  assert.deepEqual(update.params, [8, 11, 12]);
  assert.equal(calls.at(-2).type, 'commit');
  assert.equal(calls.at(-1).type, 'release');
});

test('network reassignment rolls back when destination sectorial belongs to another antenna', async () => {
  const calls = [];
  const connection = {
    async beginTransaction() { calls.push('begin'); },
    async query(sql) { calls.push(sql); return [[], []]; },
    async commit() { calls.push('commit'); },
    async rollback() { calls.push('rollback'); },
    release() { calls.push('release'); },
  };
  const db = { async getConnection() { return connection; } };
  const res = response();

  await putHandlers.get('/contratos/reasignacion-red/lote')(
    request({}, db, { contractIds: [11], antennaId: 3, sectorialId: 8 }),
    res
  );

  assert.equal(res.statusCode, 400);
  assert.ok(calls.includes('rollback'));
  assert.equal(calls.some(call => typeof call === 'string' && /UPDATE customers_contracts/.test(call)), false);
});

test('antenna deletion is refused while contracts reference its sectorials', async () => {
  const calls = [];
  const connection = {
    async beginTransaction() { calls.push('begin'); },
    async query(sql) { calls.push(sql); return [[{ id: 11 }], []]; },
    async commit() { calls.push('commit'); },
    async rollback() { calls.push('rollback'); },
    release() { calls.push('release'); },
  };
  const db = { async getConnection() { return connection; } };
  const res = response();

  await deleteHandlers.get('/antenas/:id')(request({}, db, {}, '3'), res);

  assert.equal(res.statusCode, 409);
  assert.ok(calls.includes('rollback'));
  assert.equal(calls.some(call => typeof call === 'string' && /DELETE FROM/.test(call)), false);
});

test('antenna creation persists all editable fields', async () => {
  let querySql;
  let queryParams;
  const db = { async query(sql, params) { querySql = sql; queryParams = params; return [{ insertId: 33 }, []]; } };
  const res = response();

  await postHandlers.get('/antenas')(request({}, db, {
    nombre: 'Torre Norte', numeroAntena: '12', ubicacion: 'Cerro',
    coordenadas: '26.1, -108.7', descripcion: 'Sitio principal', activo: true,
  }), res);

  assert.equal(res.statusCode, 201);
  assert.match(querySql, /name, number, location, coordinates, description, active, status/);
  assert.deepEqual(queryParams, ['Torre Norte', '12', 'Cerro', '26.1, -108.7', 'Sitio principal', 1]);
});

test('sectorial creation persists frequency and description', async () => {
  let querySql;
  let queryParams;
  const db = { async query(sql, params) { querySql = sql; queryParams = params; return [{ insertId: 18 }, []]; } };
  const res = response();

  await postHandlers.get('/sectoriales')(request({}, db, {
    antenaId: 33, nombre: 'Sectorial 1', frecuencia: '5 GHz', descripcion: 'Enlace norte', activo: true,
  }), res);

  assert.equal(res.statusCode, 201);
  assert.match(querySql, /name, frequency, description, active, status, antenna_id/);
  assert.deepEqual(queryParams, ['Sectorial 1', '5 GHz', 'Enlace norte', 1, 33]);
});

test('contract update records an end date when status changes to cancelled without one supplied', async () => {
  let querySql;
  let queryParams;
  const db = { async query(sql, params) { querySql = sql; queryParams = params; return [{ affectedRows: 1 }, []]; } };
  const res = response();

  await putHandlers.get('/contratos/:id')(request({}, db, {
    clienteId: 5,
    servicioId: 2,
    sectorialId: 8,
    fechaInicio: '2026-10-01',
    status: 'Cancelado',
  }, '51'), res);

  assert.equal(res.statusCode, 200);
  assert.match(querySql, /date_end=\?/);
  assert.match(queryParams[4], /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(queryParams[5], 2);
  assert.equal(queryParams[6], 'C');
  assert.doesNotMatch(querySql, /photo=|ip_address=|latitude=/);
});

const contractBody = { clienteId: 5, servicioId: 2, sectorialId: 8, fechaInicio: '2026-10-01', status: 'Activo' };

test('contract list returns documents, location and the client IP', async () => {
  let querySql;
  const db = { async query(sql) { querySql = sql; return [[], []]; } };
  const res = response();

  await handlers.get('/contratos')(request({}, db), res);

  assert.equal(res.statusCode, 200);
  assert.match(querySql, /cc\.photo,\s+cc\.bill,\s+cc\.ine1,\s+cc\.ine2,\s+cc\.latitude,\s+cc\.longitude,\s+cc\.ip_address,\s+cc\.house_reference/);
});

test('contract creation stores the client IP, documents and location on the contract', async () => {
  const calls = [];
  const db = { async query(sql, params) { calls.push({ sql, params }); return [{ insertId: 77 }, []]; } };
  const res = response();

  await postHandlers.get('/contratos')(request({}, db, {
    ...contractBody,
    ip: ' 192.168.1.25 ',
    fotoCasaUrl: '/customers/contratos/foto-casa/casa.jpg',
    reciboUrl: '',
    ineFrenteUrl: 'customers/contratos/ine-frente/frente.png',
    ineReversoUrl: '',
    latitud: 26.0715,
    longitud: '-108.7742',
    referencia: '  Casa azul junto a la tienda  ',
  }), res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.id, 77);
  assert.match(calls[0].sql, /INSERT INTO customers_contracts \(customer_id, service_id, sectorial_id, date_initial, date_end, status, active, antenna_no, contract_no, photo, bill, ine1, ine2, ip_address, latitude, longitude, house_reference\)/);
  assert.deepEqual(calls[0].params.slice(9), [
    '/customers/contratos/foto-casa/casa.jpg', '', 'customers/contratos/ine-frente/frente.png', '',
    '192.168.1.25', '26.0715', '-108.7742', 'Casa azul junto a la tienda',
  ]);
});

test('contract creation keeps working without the optional fields', async () => {
  const calls = [];
  const db = { async query(sql, params) { calls.push({ sql, params }); return [{ insertId: 78 }, []]; } };
  const res = response();

  await postHandlers.get('/contratos')(request({}, db, contractBody), res);

  assert.equal(res.statusCode, 200);
  assert.doesNotMatch(calls[0].sql, /photo|ip_address|latitude/);
  assert.equal(calls[0].params.length, 9);
});

test('contract update changes only the optional fields that were sent and clears an empty IP', async () => {
  let querySql;
  let queryParams;
  const db = { async query(sql, params) { querySql = sql; queryParams = params; return [{ affectedRows: 1 }, []]; } };
  const res = response();

  await putHandlers.get('/contratos/:id')(request({}, db, { ...contractBody, ip: '', latitud: '', longitud: '', referencia: '   ' }, '51'), res);

  assert.equal(res.statusCode, 200);
  assert.match(querySql, /active=\?, ip_address=\?, latitude=\?, longitude=\?, house_reference=\? WHERE id=\?/);
  assert.deepEqual(queryParams.slice(7), [null, '', '', null, '51']);
});

test('contract update stores the house reference without the surrounding spaces', async () => {
  let queryParams;
  const db = { async query(_sql, params) { queryParams = params; return [{ affectedRows: 1 }, []]; } };
  const res = response();

  await putHandlers.get('/contratos/:id')(request({}, db, { ...contractBody, referencia: ' Frente al parque, portón negro ' }, '51'), res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(queryParams.slice(7), ['Frente al parque, portón negro', '51']);
});

test('contract list returns the active flag so suspended contracts can be told apart', async () => {
  let querySql;
  const db = { async query(sql) { querySql = sql; return [[], []]; } };

  await handlers.get('/contratos')(request({}, db), response());

  assert.match(querySql, /cc\.status,\s+cc\.active,/);
});

test('suspending a contract keeps status 1 with active S so the dashboard counts it as suspended', async () => {
  let queryParams;
  const db = { async query(_sql, params) { queryParams = params; return [{ affectedRows: 1 }, []]; } };
  const res = response();

  await putHandlers.get('/contratos/:id')(request({}, db, { ...contractBody, status: 'Suspendido' }, '51'), res);

  assert.equal(res.statusCode, 200);
  assert.match(queryParams[4], /^\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(queryParams.slice(5, 7), [1, 'S']);
});

test('creating a suspended contract does not mark the client as active', async () => {
  const calls = [];
  const db = { async query(sql, params) { calls.push({ sql, params }); return [{ insertId: 80 }, []]; } };
  const res = response();

  await postHandlers.get('/contratos')(request({}, db, { ...contractBody, status: 'Suspendido' }), res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(calls[0].params.slice(5, 7), [1, 'S']);
  assert.equal(calls.some(call => /UPDATE customers SET is_customer/.test(call.sql)), false);
});

test('updating an old contract without sectorial keeps the one it has and still changes its status', async () => {
  let querySql;
  let queryParams;
  const db = { async query(sql, params) { querySql = sql; queryParams = params; return [{ affectedRows: 1 }, []]; } };

  for (const sectorialId of [0, '', null, undefined]) {
    const res = response();
    await putHandlers.get('/contratos/:id')(request({}, db, { ...contractBody, sectorialId, status: 'Suspendido' }, '51'), res);

    assert.equal(res.statusCode, 200);
    assert.doesNotMatch(querySql, /sectorial_id/);
    assert.deepEqual(queryParams.slice(0, 2), [5, 2]);
    assert.deepEqual(queryParams.slice(4, 6), [1, 'S']);
    assert.equal(queryParams.at(-1), '51');
  }
});

test('contract create and update reject an invalid IP, file path, location or reference before querying', async () => {
  const invalidBodies = [
    { ip: '999.1.1.1' },
    { ip: '192.168.1' },
    { ip: 'abc' },
    { fotoCasaUrl: 'javascript:alert(1)' },
    { reciboUrl: '../../etc/passwd' },
    { latitud: 26.07, longitud: '' },
    { latitud: 91, longitud: -108 },
    { latitud: 'abc', longitud: 'def' },
    { referencia: 'x'.repeat(501) },
  ];

  for (const extra of invalidBodies) {
    for (const handler of [postHandlers.get('/contratos'), putHandlers.get('/contratos/:id')]) {
      let queryCount = 0;
      const db = { async query() { queryCount += 1; return [{ insertId: 1 }, []]; } };
      const res = response();

      await handler(request({}, db, { ...contractBody, ...extra }, '51'), res);

      assert.equal(res.statusCode, 400, JSON.stringify(extra));
      assert.equal(queryCount, 0);
      assert.ok(res.body.error);
    }
  }
});