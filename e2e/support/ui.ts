import type { Locator, Page } from '@playwright/test';

/** Un importe en pesos como lo escribe la app ($26.400), sin depender del espacio que lo acompañe. */
export const pesos = (amount: number) => new RegExp(`\\$\\s?${String(amount).replace(/\B(?=(\d{3})+(?!\d))/g, '\\.')}(?!\\.\\d{3})`);

/** Un indicador (StatTile) no tiene rol propio: se ubica por su rótulo y se lee dentro de él. Los indicadores van antes de las listas, que pueden repetir la palabra (una insignia "Devuelto"). */
export const tile = (page: Page, label: string): Locator => page.getByRole('main').getByText(label, { exact: true }).first().locator('..');

/** La página no debe poder desplazarse de lado (criterio de Salón en celular). */
export async function noHorizontalScroll(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
}
