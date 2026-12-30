import { test as base, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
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
  const email = page.getByLabel('Correo electrónico');
  // Si la red de Docker cambia justo al cargar, Chromium aborta las peticiones (ERR_NETWORK_CHANGED) y la página queda en blanco:
  // se recarga una vez. Un formulario que sigue sin aparecer después de eso sí es un error de la app y falla.
  try { await expect(email).toBeVisible({ timeout: 15_000 }); }
  catch { await page.reload(); }
  await email.fill(accounts[account].email);
  await page.getByLabel('Contraseña', { exact: true }).fill(seedPassword());
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

/** Una persona más en otro contexto del navegador (otra sesión, otro viewport). */
export async function openAs(browser: Browser, account: Account, viewport?: { width: number; height: number }, setup?: (page: Page, context: BrowserContext) => void | Promise<void>) {
  const context = await browser.newContext({ viewport, locale: 'es-CL', timezoneId: 'America/Santiago' });
  const blocked: string[] = [];
  await context.route(remote, route => { blocked.push(route.request().url()); return route.abort(); });
  const page = await context.newPage();
  // `setup` corre antes de ingresar: sirve para observar o cortar el canal de Realtime desde el primer momento.
  await setup?.(page, context);
  await signIn(page, account);
  return { page, context, blocked };
}
