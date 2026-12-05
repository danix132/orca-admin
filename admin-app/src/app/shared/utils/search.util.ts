export function normalizeSearchText(value: unknown): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLocaleLowerCase('es');
}

export function matchesSearchTerms(values: readonly unknown[], query: unknown): boolean {
  const terms = normalizeSearchText(query).split(' ').filter(Boolean);
  if (!terms.length) return true;

  const searchableValues = values.map(normalizeSearchText);
  return terms.every(term => searchableValues.some(value => value.includes(term)));
}