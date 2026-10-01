export function readStoredJson<T>(key: string, fallback: T): T {
  const storage = getStorage();
  if (!storage) return cloneValue(fallback);

  const raw = storage.getItem(key);
  if (!raw) return cloneValue(fallback);

  try {
    return JSON.parse(raw) as T;
  } catch {
    return cloneValue(fallback);
  }
}

export function writeStoredJson<T>(key: string, value: T): void {
  const storage = getStorage();
  if (!storage) return;

  storage.setItem(key, JSON.stringify(value));
}

export function removeStoredValue(key: string): void {
  const storage = getStorage();
  if (!storage) return;

  storage.removeItem(key);
}

export function nextNumericId(items: Array<{ id: number }>): number {
  return items.reduce((max, item) => Math.max(max, item.id), 0) + 1;
}

function getStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function cloneValue<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}