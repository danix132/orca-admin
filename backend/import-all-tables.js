const fs = require('fs');
const path = require('path');
const { getNode, setNode } = require('./firebase-db');

const sqlDir = 'D:\\orca\\ORCA_BD';

// Tablas a importar (en orden de dependencias)
const TABLES_TO_IMPORT = [
  { file: 'prod_orca_services.sql', collection: 'services', idField: 'id' },
  { file: 'prod_orca_customers.sql', collection: 'customers', idField: 'id' },
  { file: 'prod_orca_customers_contracts.sql', collection: 'contracts', idField: 'id' },
  { file: 'prod_orca_contracts_payments.sql', collection: 'payments', idField: 'id' },
  { file: 'prod_orca_antennas.sql', collection: 'antennas', idField: 'id' },
  { file: 'prod_orca_antennas_sectorials.sql', collection: 'sectorials', idField: 'id' },
];

function parseInsertStatement(sql) {
  // Busca: INSERT INTO `table` (...) VALUES (...), (...), ...;
  const valueMatch = sql.match(/VALUES\s+([\s\S]+?)(?:;|$)/i);
  if (!valueMatch) return [];

  const valuesStr = valueMatch[1];
  const rows = [];
  let currentRow = [];
  let inParens = 0;
  let inQuotes = false;
  let escapeNext = false;
  let currentValue = '';

  for (let i = 0; i < valuesStr.length; i++) {
    const char = valuesStr[i];

    if (escapeNext) {
      currentValue += char;
      escapeNext = false;
      continue;
    }

    if (char === '\\') {
      escapeNext = true;
      currentValue += char;
      continue;
    }

    if (char === "'" && !inParens) {
      inQuotes = !inQuotes;
      continue;
    }

    if (inQuotes) {
      currentValue += char;
      continue;
    }

    if (char === '(') {
      inParens++;
      if (inParens === 1) currentRow = [];
      continue;
    }

    if (char === ')') {
      inParens--;
      if (inParens === 0) {
        currentRow.push(currentValue.trim());
        rows.push(currentRow);
        currentValue = '';
      }
      continue;
    }

    if (char === ',' && inParens === 1) {
      currentRow.push(currentValue.trim());
      currentValue = '';
      continue;
    }

    currentValue += char;
  }

  return rows;
}

function normalizeCell(value) {
  if (value === 'NULL') return null;
  if (value === 'true') return 1;
  if (value === 'false') return 0;
  if (/^\d+$/.test(value)) return Number(value);
  if (/^-?\d+\.\d+$/.test(value)) return Number(value);
  return value;
}

function getColumnsFromSQL(sql) {
  const match = sql.match(/INSERT INTO `\w+`\s*\(([\s\S]*?)\)\s*VALUES/i);
  if (!match) return [];
  return match[1]
    .split(',')
    .map((col) => col.trim().replace(/`/g, ''))
    .filter((col) => col);
}

async function importTable(filePath, collectionName, idField) {
  try {
    const sql = fs.readFileSync(filePath, 'utf-8');
    const columns = getColumnsFromSQL(sql);
    const rows = parseInsertStatement(sql);

    if (rows.length === 0) {
      console.log(`⚠ ${collectionName}: No data found`);
      return 0;
    }

    const firebaseData = {};
    for (const row of rows) {
      const obj = {};
      for (let i = 0; i < columns.length; i++) {
        obj[columns[i]] = normalizeCell(row[i]);
      }

      // Usa el ID como clave en Firebase
      const id = obj[idField];
      if (id != null) {
        firebaseData[id] = obj;
      }
    }

    // Guarda en Firebase
    const response = await setNode(collectionName, firebaseData);
    console.log(`✓ ${collectionName}: ${rows.length} registros importados`);
    
    // Verifica que se guardó
    const verify = await getNode(collectionName);
    const saved = Object.keys(verify || {}).length;
    console.log(`  Verificación: ${saved} registros en Firebase`);
    
    return rows.length;
  } catch (err) {
    console.error(`✗ ${collectionName}: ${err.message}`);
    return 0;
  }
}

(async () => {
  console.log('Importando tablas a Firebase...\n');

  let totalImported = 0;
  for (const table of TABLES_TO_IMPORT) {
    const filePath = path.join(sqlDir, table.file);
    if (!fs.existsSync(filePath)) {
      console.log(`⚠ Archivo no encontrado: ${table.file}`);
      continue;
    }
    const count = await importTable(filePath, table.collection, table.idField);
    totalImported += count;
  }

  console.log(`\n✔ Total de registros importados: ${totalImported}`);
})();
