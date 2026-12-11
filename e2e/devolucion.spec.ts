import { asUser, openShift, requestBill, sentOrder, settleCash } from './support/api.ts';
import { expect, freshDatabase, signIn, test } from './support/test.ts';
import { pesos, tile } from './support/ui.ts';

freshDatabase();
// Una venta de $7.000 que primero mira el cajero y después devuelve el admin.
test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  test.setTimeout(60_000);
  const cashier = await asUser('cajero');
  await openShift(cashier, 5000);
  const waiter = await asUser('mesero');
  const orderId = await sentOrder(waiter, '5', [{ product: 'Pescado del Día' }]);
  await requestBill(waiter, orderId);
  await settleCash(cashier, orderId);
});

test('el cajero ve la venta del turno, pero no puede devolverla', async ({ page }) => {
  await signIn(page, 'cajero');
  await page.goto('/caja/ventas');
  await page.getByRole('button', { name: /^Ver detalle del cobro de la mesa 5/ }).click();
  const detail = page.getByRole('dialog', { name: 'Detalle del pedido cobrado' });
  await expect(detail).toContainText('Pescado del Día');
  await expect(detail.getByRole('button', { name: /^Registrar devolución/ })).toHaveCount(0);
});

test('el admin devuelve el pago y la devolución aparece en Ventas y en el Resumen', async ({ page }) => {
  await signIn(page, 'admin');
  await page.goto('/admin/ventas');
  await expect(tile(page, 'Cobrado')).toContainText(pesos(7000));
  await expect(tile(page, 'Devuelto')).toContainText(pesos(0));

  await page.getByRole('button', { name: /^Ver pedido de la mesa 5/ }).click();
  const detail = page.getByRole('dialog', { name: 'Detalle del pedido cobrado' });
  await detail.getByRole('button', { name: /^Registrar devolución/ }).click();
  const confirm = detail.getByRole('button', { name: 'Confirmar devolución' });
  await expect(confirm).toBeDisabled();
  await detail.getByLabel('Motivo').fill('El cliente no quedó conforme');
  await detail.getByRole('checkbox', { name: /ya fue devuelto al cliente/ }).check();
  await confirm.click();
  await expect(detail.getByText('Motivo: El cliente no quedó conforme')).toBeVisible();
  await detail.getByRole('button', { name: 'Cerrar' }).click();

  // Ventas: el cobro queda como devuelto y los totales lo reflejan.
  await expect(tile(page, 'Devuelto')).toContainText(pesos(7000));
  await expect(tile(page, 'Cobrado')).toContainText(pesos(0));
  await expect(page.getByRole('list', { name: 'Cobros del período' })).toContainText('Devuelto');
  await page.getByRole('tab', { name: 'Devoluciones' }).click();
  const refunds = page.getByRole('list', { name: 'Devoluciones' });
  await expect(refunds).toContainText('Motivo: El cliente no quedó conforme');
  await expect(refunds).toContainText(pesos(7000));
  await expect(refunds).toContainText('Ana Admin');

  // Resumen del día: mismo importe devuelto y el cobro marcado como devuelto.
  await page.getByRole('navigation', { name: 'Navegación principal' }).getByRole('link', { name: 'Resumen' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Resumen' })).toBeVisible();
  await expect(tile(page, 'Devuelto')).toContainText(pesos(7000));
  await expect(tile(page, 'Cobrado')).toContainText(pesos(0));
  await expect(tile(page, 'Cobros')).toContainText('1 devuelto');
});
