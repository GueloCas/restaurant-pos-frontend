import { staleOrderHours, validStaleOrderHours } from '../dashboard/model';

export const restaurantNameLimit = 100;
export const validRestaurantName = (name: string) => name.trim().length > 0 && name.trim().length <= restaurantNameLimit;

/** Horas escritas en el campo: solo enteros. Devuelve null si no sirven (vacío, decimal, fuera de 1 a 168). */
export function parseStaleHours(text: string): number | null {
  const value = text.trim() === '' ? NaN : Number(text);
  return validStaleOrderHours(value) ? value : null;
}

/** Texto inicial del campo: el valor guardado o, si falta o no sirve, el que usa la base por defecto. */
export const staleHoursText = (settings: unknown) => String(staleOrderHours(settings));

/** Conserva las demás claves de la configuración y cambia solo las horas. */
export function mergeSettings(current: unknown, hours: number): Record<string, unknown> {
  const base = typeof current === 'object' && current !== null && !Array.isArray(current) ? current as Record<string, unknown> : {};
  return { ...base, stale_order_hours: hours };
}

export const NOT_UPDATED = 'SETTINGS_NOT_UPDATED';

export function settingsError(error: unknown): string {
  const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
  const message = error instanceof Error ? error.message : typeof error === 'object' && error !== null && 'message' in error ? String(error.message) : '';
  if (message === NOT_UPDATED || code === '42501') return 'No se guardó nada: tu cuenta no puede cambiar la configuración de este restaurante.';
  if (code === '23514') return 'Revisa los datos: las horas deben ser un número entero entre 1 y 168.';
  return 'No pudimos confirmar el cambio. Actualiza la pantalla para ver qué quedó guardado y vuelve a intentarlo.';
}
