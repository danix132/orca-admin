const fs = require('fs');
const path = require('path');
const { getNode, setNode } = require('../firebase-db');

const ROOT = path.join(__dirname, '..', '..');
const SQL_DIR = path.join(ROOT, 'ORCA_BD');

function readSql(fileName) {
  return fs.readFileSync(path.join(SQL_DIR, fileName), 'utf8');
}

function parseInsertStatement(sql, tableName) {
  const pattern = new RegExp('INSERT INTO `'+ tableName +'` VALUES\\s*([\\s\\S]*?);', 'i');
  const match = sql.match(pattern);
  if (!match) {
    throw new Error(`No INSERT statement found for ${tableName}`);
  }
  return parseTuples(match[1]);
}

function parseTuples(valueText) {
  const rows = [];
  let i = 0;

  while (i < valueText.length) {
    while (i < valueText.length && /[\s,]/.test(valueText[i])) i += 1;
    if (i >= valueText.length) break;
    if (valueText[i] !== '(') throw new Error('Expected tuple opening parenthesis');
    i += 1;

    const row = [];
    let cell = '';
    let inString = false;

    while (i < valueText.length) {
      const ch = valueText[i];

      if (inString) {
        if (ch === "'") {
          if (valueText[i + 1] === "'") {
            cell += "'";
            i += 2;
            continue;
          }
          inString = false;
          i += 1;
          continue;
        }
        cell += ch;
        i += 1;
        continue;
      }

      if (ch === "'") {
        inString = true;
        i += 1;
        continue;
      }

      if (ch === ',') {
        row.push(normalizeCell(cell));
        cell = '';
        i += 1;
        continue;
      }

      if (ch === ')') {
        row.push(normalizeCell(cell));
        i += 1;
        break;
      }

      cell += ch;
      i += 1;
    }

    rows.push(row);
  }

  return rows;
}

function normalizeCell(value) {
  const trimmed = value.trim();
  if (trimmed.toUpperCase() === 'NULL') return null;
  if (trimmed === '') return '';
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
    return trimmed.includes('.') ? Number(trimmed) : parseInt(trimmed, 10);
  }
  return trimmed;
}

function mapRoleRow(row) {
  return {
    id: Number(row[0]),
    name: row[1],
    description: row[2],
    is_group: Boolean(Number(row[3])),
    status: Boolean(Number(row[4])),
  };
}

function mapUserRow(row) {
  return {
    id: Number(row[0]),
    password: row[1],
    last_login: row[2],
    is_superuser: Boolean(Number(row[3])),
    created: row[4],
    modified: row[5],
    email: row[6],
    first_name: row[7],
    last_name: row[8],
    phone: row[9],
    avatar: row[10],
    facebook: row[11],
    twitter: row[12],
    is_active: Boolean(Number(row[13])),
    is_superadmin: Boolean(Number(row[14])),
    status: Boolean(Number(row[15])),
    role_id: row[16] === null || row[16] === '' ? null : Number(row[16]),
  };
}

function toObjectById(items) {
  return items.reduce((acc, item) => {
    acc[String(item.id)] = item;
    return acc;
  }, {});
}

async function main() {
  const rolesSql = readSql('prod_orca_roles.sql');
  const usersSql = readSql('prod_orca_users.sql');

  const roles = parseInsertStatement(rolesSql, 'roles').map(mapRoleRow);
  const users = parseInsertStatement(usersSql, 'users').map(mapUserRow);

  // Importar exacto lo que ya existía en SQL.
  await setNode('roles', toObjectById(roles));
  await setNode('users', toObjectById(users));

  console.log(`Imported ${users.length} users and ${roles.length} roles into Firebase.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});