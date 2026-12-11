export function chileToday(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const part = (type: string) => parts.find(item => item.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}
export function validSalesRange(from: string, to: string) {
  const valid = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
  return valid(from) && valid(to) && from <= to && Date.parse(to) - Date.parse(from) <= 366 * 86400000;
}

/**
 * Primer instante de ese día (AAAA-MM-DD) en Chile. Santiago va 3 o 4 horas detrás de UTC, así que el día empieza a las
 * 03:00 o a las 04:00 UTC: se toma el primer candidato que ya cae en ese día. Cuando el reloj se adelanta a medianoche
 * (primer domingo de septiembre) no existe la 00:00 y el día empieza a la 01:00.
 */
export function chileDayStart(day: string): Date {
  const [year, month, date] = day.split('-').map(Number);
  const candidates = [3, 4].map(hours => new Date(Date.UTC(year, month - 1, date, hours))).filter(candidate => chileToday(candidate) === day);
  return candidates[0] ?? new Date(Date.UTC(year, month - 1, date, 4));
}

/** [inicio, fin) del rango de días, en ISO, para filtrar por fecha y hora de Chile. */
export function chileRange(from: string, to: string): { start: string; end: string } {
  const next = new Date(Date.parse(to) + 86_400_000).toISOString().slice(0, 10);
  return { start: chileDayStart(from).toISOString(), end: chileDayStart(next).toISOString() };
}

export const pageSize = 20;
export const pageCount = (count: number) => Math.max(1, Math.ceil(count / pageSize));

export function salesError(error: unknown): string {
  const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
  if (code === '42501') return 'Tu cuenta no tiene acceso a esta información.';
  return 'No pudimos cargar la información. Comprueba tu conexión y vuelve a intentarlo.';
}
