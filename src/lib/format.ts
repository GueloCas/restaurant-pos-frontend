// Formatos compartidos: pesos chilenos y horas de Chile, sin importar la zona horaria del equipo.
export const timeZone = 'America/Santiago';

const pesos = new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 });
/** $14.900 · un importe negativo lleva el signo delante del símbolo: -$1.000 (Intl lo entrega como "$-1.000"). */
export const money = {
  format(amount: number): string {
    const text = pesos.format(Math.abs(amount));
    // Un importe que redondea a $0 no lleva signo.
    return amount < 0 && /[1-9]/.test(text) ? `-${text}` : text;
  },
};
/** 08-12-26, 18:05 */
export const dateTime = new Intl.DateTimeFormat('es-CL', { dateStyle: 'short', timeStyle: 'short', timeZone });
/** 08-12 18:05 */
export const dayMonthTime = new Intl.DateTimeFormat('es-CL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone });
/** 18:05 */
export const time = new Intl.DateTimeFormat('es-CL', { hour: '2-digit', minute: '2-digit', timeZone });
/** martes, 8 de diciembre */
export const longDate = new Intl.DateTimeFormat('es-CL', { weekday: 'long', day: 'numeric', month: 'long', timeZone });

/** Tiempo transcurrido en texto corto: "recién", "hace 25 min", "hace 2 h 5 min", "hace 3 d". */
export function elapsed(from: string | Date, now: Date = new Date()): string {
  const start = typeof from === 'string' ? new Date(from) : from;
  const minutes = Math.floor((now.getTime() - start.getTime()) / 60_000);
  if (!Number.isFinite(minutes)) return '';
  if (minutes < 1) return 'recién';
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return minutes % 60 ? `hace ${hours} h ${minutes % 60} min` : `hace ${hours} h`;
  return `hace ${Math.floor(hours / 24)} d`;
}
