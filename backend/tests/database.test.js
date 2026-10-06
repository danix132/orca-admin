const assert = require('node:assert/strict');
const test = require('node:test');
const { ensureHouseReferenceColumn } = require('../database');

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