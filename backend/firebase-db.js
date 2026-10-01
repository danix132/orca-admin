const FIREBASE_DB_URL = process.env.FIREBASE_DB_URL || 'https://orca-internet-default-rtdb.firebaseio.com';

function buildUrl(path) {
  const normalized = String(path || '').replace(/^\/+|\/+$/g, '');
  return `${FIREBASE_DB_URL}/${normalized}.json`;
}

async function getNode(path) {
  const response = await fetch(buildUrl(path));
  if (!response.ok) {
    throw new Error(`Firebase GET failed for ${path}`);
  }
  return response.json();
}

async function setNode(path, value) {
  const response = await fetch(buildUrl(path), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(value),
  });
  if (!response.ok) {
    throw new Error(`Firebase PUT failed for ${path}`);
  }
}

function collectionToArray(data) {
  if (!data) return [];
  if (Array.isArray(data)) return data.filter((item) => item != null);
  return Object.values(data);
}

function sortById(items) {
  return [...items].sort((a, b) => Number(a.id || 0) - Number(b.id || 0));
}

module.exports = {
  getNode,
  setNode,
  collectionToArray,
  sortById,
  FIREBASE_DB_URL,
};