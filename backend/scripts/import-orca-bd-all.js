const fs = require('fs');
const path = require('path');
const { getNode, setNode } = require('../firebase-db');

const SQL_DIR = 'D:/orca/ORCA_BD';

function getSqlFiles(dir) {
  return fs
    .readdirSync(dir)
    .filter((name) => name.toLowerCase().endsWith('.sql'))
    .sort((a, b) => a.localeCompare(b));
}

function extractTableName(sql, fallbackName) {
  const createMatch = sql.match(/CREATE TABLE\s+`([^`]+)`/i);
  if (createMatch) return createMatch[1];

  const insertMatch = sql.match(/INSERT INTO\s+`([^`]+)`/i);
  if (insertMatch) return insertMatch[1];

  return fallbackName.replace(/^prod_orca_/, '').replace(/\.sql$/i, '');
}

function extractColumns(sql) {
  const createMatch = sql.match(/CREATE TABLE\s+`[^`]+`\s*\(([\s\S]*?)\)\s*ENGINE/i);
  if (!createMatch) return [];

  return createMatch[1]
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('`'))
    .map((line) => {
      const m = line.match(/^`([^`]+)`/);
      return m ? m[1] : null;
    })
    .filter(Boolean);
}

function splitStatements(sql) {
  const statements = [];
  let start = 0;
  let inQuote = false;
  let escaped = false;

  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];

    if (escaped) {
      escaped = false;
      continue;
    }

    if (ch === '\\' && inQuote) {
      escaped = true;
      continue;
    }

    if (ch === "'" && !escaped) {
      inQuote = !inQuote;
      continue;
    }

    if (ch === ';' && !inQuote) {
      const s = sql.slice(start, i + 1).trim();
      if (s) statements.push(s);
      start = i + 1;
    }
  }

  const tail = sql.slice(start).trim();
  if (tail) statements.push(tail);

  return statements;
}

function normalizeValue(raw) {
  const value = raw.trim();
  if (value.toUpperCase() === 'NULL') return null;
  if (value === '') return '';
  if (/^-?\d+$/.test(value)) return Number(value);
  if (/^-?\d+\.\d+$/.test(value)) return Number(value);
  return value;
}

function parseTupleContent(tupleContent) {
  const out = [];
  let cur = '';
  let inQuote = false;
  let escaped = false;

  for (let i = 0; i < tupleContent.length; i++) {
    const ch = tupleContent[i];

    if (escaped) {
      cur += ch;
      escaped = false;
      continue;
    }

    if (ch === '\\' && inQuote) {
      escaped = true;
      cur += ch;
      continue;
    }

    if (ch === "'" && !escaped) {
      inQuote = !inQuote;
      continue;
    }

    if (ch === ',' && !inQuote) {
      out.push(normalizeValue(cur));
      cur = '';
      continue;
    }

    cur += ch;
  }

  out.push(normalizeValue(cur));
  return out;
}

function parseInsertValuesSegment(segment) {
  const rows = [];
  let depth = 0;
  let inQuote = false;
  let escaped = false;
  let tuple = '';

  for (let i = 0; i < segment.length; i++) {
    const ch = segment[i];

    if (escaped) {
      if (depth > 0) tuple += ch;
      escaped = false;
      continue;
    }

    if (ch === '\\' && inQuote) {
      if (depth > 0) tuple += ch;
      escaped = true;
      continue;
    }

    if (ch === "'" && !escaped) {
      inQuote = !inQuote;
      if (depth > 0) tuple += ch;
      continue;
    }

    if (!inQuote && ch === '(') {
      depth += 1;
      if (depth === 1) {
        tuple = '';
        continue;
      }
    }

    if (!inQuote && ch === ')') {
      depth -= 1;
      if (depth === 0) {
        rows.push(parseTupleContent(tuple));
        tuple = '';
        continue;
      }
    }

    if (depth > 0) tuple += ch;
  }

  return rows;
}

function parseRows(sql) {
  const statements = splitStatements(sql);
  const rows = [];

  for (const stmt of statements) {
    if (!/^INSERT INTO\s+`[^`]+`\s+VALUES\s+/i.test(stmt)) continue;
    const valuesPart = stmt.replace(/^INSERT INTO\s+`[^`]+`\s+VALUES\s+/i, '').replace(/;\s*$/, '');
    rows.push(...parseInsertValuesSegment(valuesPart));
  }

  return rows;
}

function rowToObject(row, columns) {
  const obj = {};
  const len = Math.min(row.length, columns.length);
  for (let i = 0; i < len; i++) {
    obj[columns[i]] = row[i];
  }
  return obj;
}

async function importFile(fileName) {
  const filePath = path.join(SQL_DIR, fileName);
  const sql = fs.readFileSync(filePath, 'utf8');

  const tableName = extractTableName(sql, fileName);
  const columns = extractColumns(sql);

  if (columns.length === 0) {
    return { fileName, tableName, parsed: 0, saved: 0, skipped: true, reason: 'Sin columnas detectables' };
  }

  const rows = parseRows(sql);
  if (rows.length === 0) {
    return { fileName, tableName, parsed: 0, saved: 0, skipped: true, reason: 'Sin INSERT VALUES' };
  }

  const payload = {};
  const idColIndex = columns.indexOf('id');

  for (let i = 0; i < rows.length; i++) {
    const obj = rowToObject(rows[i], columns);
    const key = idColIndex >= 0 && obj.id != null ? String(obj.id) : String(i + 1);
    payload[key] = obj;
  }

  await setNode(tableName, payload);
  const verify = await getNode(tableName);
  const saved = verify && typeof verify === 'object' ? Object.keys(verify).length : 0;

  return { fileName, tableName, parsed: rows.length, saved, skipped: false };
}

(async () => {
  try {
    const files = getSqlFiles(SQL_DIR);
    const results = [];

    console.log(`Iniciando import de ${files.length} archivos SQL desde ${SQL_DIR}`);

    for (const file of files) {
      const res = await importFile(file);
      results.push(res);

      if (res.skipped) {
        console.log(`SKIP ${res.fileName} -> ${res.reason}`);
      } else {
        console.log(`OK   ${res.fileName} -> ${res.tableName}: parseados=${res.parsed}, guardados=${res.saved}`);
      }
    }

    const imported = results.filter((r) => !r.skipped);
    const skipped = results.filter((r) => r.skipped);

    console.log('\nResumen:');
    console.log(`Archivos totales: ${results.length}`);
    console.log(`Importados: ${imported.length}`);
    console.log(`Omitidos: ${skipped.length}`);

    const mismatches = imported.filter((r) => r.saved !== r.parsed);
    if (mismatches.length > 0) {
      console.log('Diferencias detectadas (parseados != guardados):');
      for (const m of mismatches) {
        console.log(` - ${m.fileName}: parseados=${m.parsed}, guardados=${m.saved}`);
      }
    } else {
      console.log('Sin diferencias entre parseados y guardados en los importados.');
    }
  } catch (err) {
    console.error('Error general importando SQLs:', err);
    process.exitCode = 1;
  }
})();
