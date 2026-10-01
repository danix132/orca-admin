const FIREBASE_DB_URL = 'https://orca-internet-default-rtdb.firebaseio.com';

function normalizePath(path: string): string {
  return path.replace(/^\/+|\/+$/g, '');
}

function buildUrl(path: string): string {
  return `${FIREBASE_DB_URL}/${normalizePath(path)}.json`;
}

function cloneValue<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function toArray<T>(value: unknown): T[] {
  if (Array.isArray(value)) {
    return value.filter((item): item is T => item != null);
  }
  if (value && typeof value === 'object') {
    return Object.values(value as Record<string, T | null>).filter((item): item is T => item != null);
  }
  return [];
}

function sortById<T extends { id?: number }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const aId = typeof a.id === 'number' ? a.id : 0;
    const bId = typeof b.id === 'number' ? b.id : 0;
    return aId - bId;
  });
}

async function requestJson(path: string, init?: RequestInit): Promise<Response | null> {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') {
    return null;
  }

  try {
    const method = (init?.method || 'GET').toUpperCase();
    const hasBody = init?.body != null;
    const headers: HeadersInit = hasBody || method !== 'GET'
      ? { 'Content-Type': 'application/json', ...(init?.headers || {}) }
      : { ...(init?.headers || {}) };

    return await fetch(buildUrl(path), {
      headers,
      ...init,
    });
  } catch {
    return null;
  }
}

export async function readFirebaseCollection<T extends { id?: number }>(path: string): Promise<T[] | null> {
  const response = await requestJson(path, { method: 'GET' });
  if (!response || !response.ok) {
    return null;
  }

  try {
    const payload = await response.json();
    if (payload == null) {
      return [];
    }
    return sortById(toArray<T>(payload));
  } catch {
    return null;
  }
}

export async function writeFirebaseCollection<T extends { id: number }>(path: string, items: T[]): Promise<void> {
  const response = await requestJson(path, {
    method: 'PUT',
    body: JSON.stringify(
      items.reduce<Record<string, T>>((acc, item) => {
        acc[String(item.id)] = item;
        return acc;
      }, {}),
    ),
  });

  if (!response || !response.ok) {
    throw new Error(`Firebase write failed for ${path}`);
  }
}

export async function readFirebaseValue<T>(path: string): Promise<T | null> {
  const response = await requestJson(path, { method: 'GET' });
  if (!response || !response.ok) {
    return null;
  }

  try {
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

export async function writeFirebaseValue<T>(path: string, value: T): Promise<void> {
  const response = await requestJson(path, {
    method: 'PUT',
    body: JSON.stringify(value),
  });

  if (!response || !response.ok) {
    throw new Error(`Firebase write failed for ${path}`);
  }
}

export async function removeFirebaseValue(path: string): Promise<void> {
  const response = await requestJson(path, { method: 'DELETE' });
  if (!response || !response.ok) {
    throw new Error(`Firebase delete failed for ${path}`);
  }
}

export { cloneValue };
