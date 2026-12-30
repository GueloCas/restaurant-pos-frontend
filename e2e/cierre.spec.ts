import { asUser, cancelOpenOrders, openShift, requestBill, sentOrder, settleCash } from './support/api.ts';
import { expect, freshDatabase, openAs, signIn, test } from './support/test.ts';
import { pesos } from './support/ui.ts';

freshDatabase();
test.describe.configure({ mode: 'serial' });

test('el cajero cierra el turno con un faltante y el admin lo ve en Cierres de caja', async ({ page, browser }) => {
  // Estado previo: turno con $10.000 de fondo y un cobro en efectivo de $7.000, así que se esperan $17.000.
  const cashier = await asUser('cajero');
  await openShift(cashier, 10000);
  const waiter = await asUser('mesero');
  const orderId = await sentOrder(waiter, '5', [{ product: 'Pescado del Día' }]);
  await requestBill(waiter, orderId);
  await settleCash(cashier, orderId);

  await signIn(page, 'cajero');

  // Con pedidos abiertos (los dos de ejemplo del seed) la base no deja cerrar.
  await page.getByRole('button', { name: 'Cerrar turno' }).click();
  const blocked = page.getByRole('dialog', { name: 'Cerrar turno de caja' });
  await expect(blocked).toContainText('Quedan 2 pedidos abiertos');
  await blocked.getByRole('button', { name: 'Entendido' }).click();
  await cancelOpenOrders(cashier);
  await page.reload();

  await page.getByRole('button', { name: 'Cerrar turno' }).click();
  const dialog = page.getByRole('dialog', { name: 'Cerrar turno de caja' });
  await expect(dialog).toContainText(pesos(17000));

  const confirm = dialog.getByRole('button', { name: 'Confirmar cierre' });
  await dialog.getByLabel('Efectivo contado (CLP)').fill('16000');
  await expect(dialog.getByRole('status').filter({ hasText: 'Faltante' })).toContainText(pesos(1000));
  // Con diferencia, las observaciones son obligatorias y hay que confirmar el cierre.
  await expect(confirm).toBeDisabled();
  await dialog.getByLabel(/^Observaciones/).fill('Faltó un billete de mil');
  await dialog.getByRole('checkbox', { name: /Confirmo el efectivo contado/ }).check();
  await expect(confirm).toBeEnabled();
  await confirm.click();

  // Sin turno, Caja vuelve a pedir que se abra uno.
  await expect(page.getByRole('heading', { level: 1, name: 'Abre el turno para cobrar' })).toBeVisible();

  // El admin ve el cierre con su diferencia.
  const { page: admin, context } = await openAs(browser, 'admin');
  await admin.goto('/admin/ventas?tab=cierres');
  const closing = admin.getByRole('list').filter({ hasText: 'Contado' }).getByRole('listitem').first();
  await expect(closing).toContainText(pesos(16000));
  await expect(closing).toContainText('Faltante');
  await expect(closing).toContainText(pesos(1000));
  await closing.getByRole('button', { name: /^Ver cierre/ }).click();
  const detail = admin.getByRole('dialog', { name: 'Cierre de caja' });
  await expect(detail.getByText('Efectivo esperado', { exact: true }).locator('..')).toContainText(pesos(17000));
  // La app muestra el faltante como importe negativo, con el signo delante del símbolo: -$1.000 (no $-1.000).
  const difference = detail.getByText('Diferencia', { exact: true }).locator('..');
  await expect(difference).toContainText(/-\$\s?1\.000/);
  await expect(difference).not.toContainText(/\$\s?-/);
  await expect(detail).toContainText('Faltó un billete de mil');
  await context.close();
});
