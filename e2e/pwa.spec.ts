import { expect, freshDatabase, test } from './support/test.ts';

freshDatabase();
test.use({ serviceWorkers: 'allow' });

test('la app es instalable, abre sin conexión y avisa que no la hay', async ({ page, context }) => {
  await page.goto('/login');
  const manifest = await (await page.request.get('/manifest.webmanifest')).json();
  expect(manifest).toMatchObject({ display: 'standalone', start_url: '/' });
  for (const icon of manifest.icons) expect((await page.request.get(icon.src)).headers()['content-type']).toBe('image/png');

  // La primera visita instala el service worker; desde la siguiente, él sirve la app.
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByLabel('Correo electrónico')).toBeVisible();
  await expect(page.getByRole('status', { name: 'Conexión' })).toContainText('Sin conexión');

  await context.setOffline(false);
  await expect(page.getByText('Sin conexión')).toHaveCount(0);
});
