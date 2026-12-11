import { test as base, expect, type Browser, type Page } from '@playwright/test';
import { accounts, seedPassword, type Account } from './env.ts';
import { resetDatabase } from './db.ts';

/** Ninguna prueba puede hablar con un Supabase de la nube: se corta la petición y la prueba falla. */
const remote = /^https?:\/\/[^/]*supabase\.(co|com|in)\b/i;

export const test = base.extend<{ cloudGuard: void }>({
  cloudGuard: [async ({ context }, use) => {
    const blocked: string[] = [];
    await context.route(remote, route => { blocked.push(route.request().url()); return route.abort(); });
    await use();
    expect(blocked, 'La app intentó hablar con un Supabase que no es el local').toEqual([]);
  }, { auto: true }],
});
export { expect };

/** Cada archivo parte de una base recién reiniciada. Las pruebas de un archivo comparten ese estado y no dependen de otros archivos. */
export function freshDatabase() {
  test.beforeAll(async () => { test.setTimeout(180_000); await resetDatabase(); });
}

export async function signIn(page: Page, account: Account) {
  await page.goto('/login');
  await page.getByLabel('Correo electrónico').fill(accounts[account].email);
  await page.getByLabel('Contraseña', { exact: true }).fill(seedPassword());
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

/** Una persona más en otro contexto del navegador (otra sesión, otro viewport). */
export async function openAs(browser: Browser, account: Account, viewport?: { width: number; height: number }) {
  const context = await browser.newContext({ viewport });
  const blocked: string[] = [];
  await context.route(remote, route => { blocked.push(route.request().url()); return route.abort(); });
  const page = await context.newPage();
  await signIn(page, account);
  return { page, context, blocked };
}
