const assert = require('node:assert/strict');
const test = require('node:test');
const { ensureHouseReferenceColumn, ensureNetworkCatalogColumns, ensureContractMediaColumns } = require('../database');

test('adds the customer house-reference column when missing', async () => {
  const queries = [];
  const db = {
    async query(sql) {
      queries.push(sql);
      return queries.length === 1 ? [[], []] : [{ affectedRows: 1 }, []];
    },
  };

  await ensureHouseReferenceColumn(db);

  assert.equal(queries.length, 2);
  assert.match(queries[1], /ALTER TABLE customers ADD COLUMN house_reference TEXT NULL/);
});

test('does not add the customer house-reference column twice', async () => {
  let queryCount = 0;
  const db = {
    async query() {
      queryCount += 1;
      return [[{ Field: 'house_reference' }], []];
    },
  };

  await ensureHouseReferenceColumn(db);

  assert.equal(queryCount, 1);
});

test('adds missing antennas and sectorials form columns without removing existing data', async () => {
  const queries = [];
  const db = {
    async query(sql) {
      queries.push(sql);
      return sql.startsWith('SHOW COLUMNS') ? [[], []] : [{ affectedRows: 1 }, []];
    },
  };

  await ensureNetworkCatalogColumns(db);

  const alters = queries.filter(sql => sql.startsWith('ALTER TABLE'));
  assert.equal(alters.length, 4);
  assert.match(alters[0], /ALTER TABLE antennas ADD COLUMN location VARCHAR\(255\) NULL/);
  assert.match(alters[1], /ALTER TABLE antennas ADD COLUMN coordinates VARCHAR\(100\) NULL/);
  assert.match(alters[2], /ALTER TABLE antennas_sectorials ADD COLUMN frequency VARCHAR\(100\) NULL/);
  assert.match(alters[3], /ALTER TABLE antennas_sectorials ADD COLUMN description TEXT NULL/);
});

test('keeps existing antennas and sectorials form columns unchanged', async () => {
  const queries = [];
  const db = {
    async query(sql) {
      queries.push(sql);
      return [[{ Field: sql.match(/LIKE '([^']+)'/)?.[1] }], []];
    },
  };

  await ensureNetworkCatalogColumns(db);

  assert.equal(queries.length, 4);
  assert.equal(queries.some(sql => sql.startsWith('ALTER TABLE')), false);
});

const MEDIA_MARKER = 'contract_media_from_customers_v1';
const REFERENCE_MARKER = 'contract_house_reference_from_customers_v1';
const CONTRACT_COLUMNS = ['id', 'photo', 'bill', 'ine1', 'ine2', 'latitude', 'longitude', 'ip_address', 'house_reference'];

function contractMigrationDb({ columns, migrated }) {
  const done = new Set(migrated === true ? [MEDIA_MARKER, REFERENCE_MARKER] : migrated || []);
  const calls = [];
  const db = {
    async query(sql, params) {
      calls.push({ sql, params });
      if (sql.startsWith('SHOW COLUMNS')) return [columns.map(Field => ({ Field })), []];
      if (sql.startsWith('SELECT name FROM app_migrations')) return [done.has(params[0]) ? [{ name: params[0] }] : [], []];
      return [{ affectedRows: 1 }, []];
    },
  };
  return { db, calls };
}

test('adds the contract documents, location, house reference and IP columns and copies what each customer already had', async () => {
  const { db, calls } = contractMigrationDb({ columns: ['id', 'customer_id', 'sectorial_id'], migrated: false });

  await ensureContractMediaColumns(db);

  const alter = calls.find(call => call.sql.startsWith('ALTER TABLE customers_contracts'));
  for (const column of ['photo', 'bill', 'ine1', 'ine2', 'latitude', 'longitude', 'ip_address', 'house_reference']) {
    assert.match(alter.sql, new RegExp(`ADD COLUMN ${column} `));
  }
  assert.match(alter.sql, /ADD COLUMN ip_address VARCHAR\(45\) NULL/);
  assert.match(alter.sql, /ADD COLUMN house_reference TEXT NULL/);
  const copies = calls.filter(call => call.sql.startsWith('UPDATE customers_contracts cc'));
  assert.equal(copies.length, 3);
  assert.match(copies[0].sql, /SET cc\.photo = c\.photo, cc\.bill = c\.bill, cc\.ine1 = c\.ine1, cc\.ine2 = c\.ine2/);
  assert.match(copies[1].sql, /SET cc\.latitude = c\.latitude, cc\.longitude = c\.longitude/);
  assert.match(copies[2].sql, /SET cc\.house_reference = c\.house_reference\s+WHERE cc\.house_reference IS NULL/);
  const inserts = calls.filter(call => call.sql.startsWith('INSERT INTO app_migrations'));
  assert.deepEqual(inserts.map(call => call.params), [[MEDIA_MARKER], [REFERENCE_MARKER]]);
  assert.equal(calls.some(call => /DROP|DELETE|TRUNCATE/i.test(call.sql)), false);
});

test('does not add the contract columns or copy customer data a second time', async () => {
  const { db, calls } = contractMigrationDb({ columns: CONTRACT_COLUMNS, migrated: true });

  await ensureContractMediaColumns(db);

  assert.equal(calls.some(call => call.sql.startsWith('ALTER TABLE')), false);
  assert.equal(calls.some(call => call.sql.startsWith('UPDATE')), false);
  assert.equal(calls.some(call => call.sql.startsWith('INSERT')), false);
});

test('adds only the missing contract columns when the table already has some of them', async () => {
  const { db, calls } = contractMigrationDb({ columns: ['id', 'photo', 'bill', 'ine1', 'ine2', 'latitude', 'longitude'], migrated: true });

  await ensureContractMediaColumns(db);

  const alter = calls.find(call => call.sql.startsWith('ALTER TABLE'));
  assert.match(alter.sql, /ADD COLUMN ip_address/);
  assert.match(alter.sql, /ADD COLUMN house_reference/);
  assert.doesNotMatch(alter.sql, /ADD COLUMN photo/);
});

test('copies the customer house reference into existing contracts when the media copy was already done', async () => {
  const withoutReference = CONTRACT_COLUMNS.filter(column => column !== 'house_reference');
  const { db, calls } = contractMigrationDb({ columns: withoutReference, migrated: [MEDIA_MARKER] });

  await ensureContractMediaColumns(db);

  assert.match(calls.find(call => call.sql.startsWith('ALTER TABLE')).sql, /ADD COLUMN house_reference TEXT NULL/);
  const copies = calls.filter(call => call.sql.startsWith('UPDATE'));
  assert.equal(copies.length, 1);
  assert.match(copies[0].sql, /SET cc\.house_reference = c\.house_reference/);
  assert.deepEqual(calls.filter(call => call.sql.startsWith('INSERT')).map(call => call.params), [[REFERENCE_MARKER]]);
});