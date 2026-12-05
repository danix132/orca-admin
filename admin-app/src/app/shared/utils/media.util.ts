/** Convierte la ruta guardada en la base en una URL que el navegador pueda abrir. */
export function normalizeMediaUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;

  const trimmed = value.trim();
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('data:')) return trimmed;

  return `/${trimmed.replace(/^\/+/, '')}`;
}
