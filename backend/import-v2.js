const fs = require('fs');
const path = require('path');
const { setNode } = require('./firebase-db');

const sqlDir = 'D:\\orca\\ORCA_BD';

const TABLES_TO_IMPORT = [
  { file: 'prod_orca_services.sql', collection: 'services', idField: 'id' },
  { file: 'prod_orca_customers.sql', collection: 'customers', idField: 'id' },
  { file: 'prod_orca_customers_contracts.sql', collection: 'contracts', idField: 'id' },
  { file: 'prod_orca_contracts_payments.sql', collection: 'payments', idField: 'id' },
  { file: 'prod_orca_antennas.sql', collection: 'antennas', idField: 'id' },
  { file: 'prod_orca_antennas_sectorials.sql', collection: 'sectorials', idField: 'id' },
];

function getColumnsFromCreateTable(sql) {
  const match = sql.match(/CREATE TABLE `\w+`\s*\(([\s\S]+?)\)\s*ENGINE/i);
  if (!match) return [];

  return match[1]
    .split(',')
    .map(line => {
      const col = line.trim().match(/`(\w+)`/);
      return col ? col[1] : null;
    })
    .filter(col => col && col !== 'PRIMARY' && col !== 'KEY' && !col.includes('CONSTRAINT'));
}

function parseInsertValues(sql) {
  const match = sql.match(/INSERT INTO `\w+`\s+VALUES\s+([\s\S]+?);/i);
  if (!match) return [];

  const valuesStr = match[1];
  const rows = [];
  let current = '';
  let depth = 0;
  let inQuote = false;
  let escaped = false;

  for (let i = 0; i < valuesStr.length; i++) {
    const char = valuesStr[i];

    if (escaped) {
      current += char;
      escaped = false;
      continue;
    }

    if (char === '\\' && inQuote) {
      escaped = true;
      current += char;
      continue;
    }

    if (char === "'" && (i === 0 || valuesStr[i - 1] !== '\\')) {
      inQuote = !inQuote;
      current += char;
      continue;
    }

    if (!inQuote) {
      if (char === '(') {
        if (depth === 0) current = '';
        depth++;
        continue;
      }
      if (char === ')') {
        depth--;
        if (depth === 0) {
          rows.push(parseRow(current));
          current = '';
        } else {
          current += char;
        }
        continue;
      }
      if (char === ',' && depth === 1) {
        current += char;
        continue;
      }
    }

    current += char;
  }

  return rows;
}

function parseRow(rowStr) {
  const values = [];
  let current = '';
  let inQuote = false;
  let escaped = false;

  for (let i = 0; i < rowStr.length; i++) {
    const char = rowStr[i];

    if (escaped) {
      current += char;
      escaped = false;
      continue;
    }

    if (char === '\\' && inQuote) {
      escaped = true;
      current += char;
      continue;
    }

    if (char === "'" && (i === 0 || rowStr[i - 1] !== '\\')) {
      inQuote = !inQuote;
      continue;
    }

    if (char === ',' && !inQuote) {
      values.push(normalizeValue(current.trim()));
      current = '';
      continue;
    }

    current += char;
  }

  if (current) {
    values.push(normalizeValue(current.trim()));
  }

  return values;
}

function normalizeValue(value) {
  if (value === 'NULL') return null;
  if (value.toLowerCase() === 'true') return 1;
  if (value.toLowerCase() === 'false') return 0;
  if (/^\d+$/.test(value)) return Number(value);
  if (/^-?\d+\.\d+$/.test(value)) return Number(value);
  // Remove quotes if present
  if ((value.startsWith("'") && value.endsWith("'")) || (value.startsWith('"') && value.endsWith('"'))) {
    return value.slice(1, -1);
  }
  return value;
}

async function importTable(filePath, collectionName, idField) {
  try {
    console.log(`📥 Importando ${collectionName}...`);
    const sql = fs.readFileSync(filePath, 'utf-8');

    const columns = getColumnsFromCreateTable(sql);
    if (columns.length === 0) {
      console.log(`⚠ No se pudieron extraer columnas`);
      return 0;
    }

    const rows = parseInsertValues(sql);
    if (rows.length === 0) {
      console.log(`⚠ No hay datos`);
      return 0;
    }

    console.log(`  Columnas: ${columns.join(', ')}`);
    console.log(`  Registros a importar: ${rows.length}`);

    const data = {};
    for (const row of rows) {
      const obj = {};
      for (let i = 0; i < columns.length && i < row.length; i++) {
        obj[columns[i]] = row[i];
      }
      const id = obj[idField];
      if (id != null) {
        data[id] = obj;
      }
    }

    // Guardar en Firebase
    await setNode(collectionName, data);
    console.log(`✓ ${collectionName}: ${Object.keys(data).length} registros guardados\n`);

    return Object.keys(data).length;
  } catch (err) {
    console.error(`✗ Error en ${collectionName}: ${err.message}\n`);
    return 0;
  }
}

(async () => {
  console.log('🚀 Importando todas las tablas a Firebase\n');

  let total = 0;
  for (const table of TABLES_TO_IMPORT) {
    const filePath = path.join(sqlDir, table.file);
    if (!fs.existsSync(filePath)) {
      console.log(`⚠ No encontrado: ${table.file}\n`);
      continue;
    }
    const count = await importTable(filePath, table.collection, table.idField);
    total += count;
  }

  console.log(`✅ Total importado: ${total} registros`);
})();
