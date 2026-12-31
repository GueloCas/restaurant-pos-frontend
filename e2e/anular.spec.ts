import { asUser, openShift, sentOrder } from './support/api.ts';
import { expect, freshDatabase, openAs, test } from './support/test.ts';

freshDatabase();

test('el cajero anula un producto ya enviado: baja el total y la comanda lo marca', async ({ browser }) => {
  await openShift(await asUser('cajero'), 20000);
  const orderId = await sentOrder(await asUser('mesero'), '4', [{ product: 'Papas con Carne Mechada' }, { product: 'Pescado del Día', quantity: 2 }]);
  const cashier = await openAs(browser, 'cajero', { width: 1280, height: 800 });
  const page = cashier.page;
  try {
    await page.goto(`/caja/cobro/${orderId}`);
    await page.getByRole('button', { name: 'Anular: Pescado del Día' }).click();
    const dialog = page.getByRole('dialog', { name: 'Anular Pescado del Día' });
    const confirm = dialog.getByRole('button', { name: 'Anular 1' });
    await expect(confirm).toBeDisabled();
    await dialog.getByLabel('Motivo de la anulación').fill('El cliente cambió de opinión');
    await confirm.click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('region', { name: 'Anulados' })).toContainText('Pescado del Día');
    // Eran dos: queda una en el pedido.
    await expect(page.getByRole('region', { name: 'Enviados' })).toContainText('1 × Pescado del Día');

    await page.goto('/caja/comandas');
    const kitchen = page.getByRole('article', { name: 'Cocina, mesa 4' });
    await expect(kitchen.getByRole('listitem').filter({ hasText: 'Pescado del Día' })).toContainText('1 anulado');
    await expect(kitchen.getByRole('listitem').filter({ hasText: 'Papas con Carne Mechada' })).not.toContainText('anulado');
  } finally { await cashier.context.close(); }
});

test('el mesero no puede anular lo enviado', async ({ browser }) => {
  await sentOrder(await asUser('mesero'), '5', [{ product: 'Pescado del Día' }]);
  const waiter = await openAs(browser, 'mesero', { width: 375, height: 812 });
  try {
    await waiter.page.goto('/salon/mesas');
    await waiter.page.getByRole('link', { name: /^Mesa 5/ }).click();
    await expect(waiter.page.getByRole('region', { name: 'Enviados' })).toBeVisible();
    await expect(waiter.page.getByRole('button', { name: /^Anular:/ })).toHaveCount(0);
  } finally { await waiter.context.close(); }
});
