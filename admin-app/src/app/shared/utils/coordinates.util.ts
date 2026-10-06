export interface Coordinates {
  lat: number;
  lng: number;
}

const NUMBER = '-?\\d+(?:\\.\\d+)?';

function validCoordinates(lat: number, lng: number): Coordinates | null {
  const ok = Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  return ok ? { lat, lng } : null;
}

function parseGoogleMapsUrl(text: string): Coordinates | null {
  // El pin exacto (!3d/!4d) es más preciso que el centro de la vista (@lat,lng)
  const patterns = [
    new RegExp(`!3d(${NUMBER})!4d(${NUMBER})`),
    new RegExp(`@(${NUMBER}),(${NUMBER})`),
    new RegExp(`[?&](?:q|ll|query|center)=(${NUMBER})(?:,|%2C)\\s*(${NUMBER})`),
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) return validCoordinates(Number(match[1]), Number(match[2]));
  }
  return null;
}

function parseDms(text: string): Coordinates | null {
  const dms = /(\d{1,3})\s*°\s*(?:(\d{1,2})\s*'\s*)?(?:(\d{1,2}(?:\.\d+)?)\s*(?:"|'')?\s*)?([NSEWO])/gi;
  const parts = [...text.matchAll(dms)].map(match => {
    const value = Number(match[1]) + Number(match[2] ?? 0) / 60 + Number(match[3] ?? 0) / 3600;
    const direction = match[4].toUpperCase();
    return { value: 'SWO'.includes(direction) ? -value : value, direction };
  });
  if (parts.length !== 2) return null;

  const [first, second] = parts;
  const firstIsLongitude = 'EWO'.includes(first.direction);
  if (firstIsLongitude === 'EWO'.includes(second.direction)) return null;
  return firstIsLongitude
    ? validCoordinates(second.value, first.value)
    : validCoordinates(first.value, second.value);
}

/** Acepta decimal ("26.07, -108.77"), grados/minutos/segundos y enlaces de Google Maps. */
export function parseCoordinates(input: string): Coordinates | null {
  const text = input
    .trim()
    .replace(/[′’‘]/g, "'")
    .replace(/[″”“]/g, '"')
    .replace(/[º˚]/g, '°');
  if (!text) return null;

  if (/^https?:\/\//i.test(text) || text.includes('google.')) return parseGoogleMapsUrl(text);
  if (text.includes('°')) return parseDms(text);

  const numbers = text.match(new RegExp(NUMBER, 'g'));
  return numbers?.length === 2 ? validCoordinates(Number(numbers[0]), Number(numbers[1])) : null;
}
