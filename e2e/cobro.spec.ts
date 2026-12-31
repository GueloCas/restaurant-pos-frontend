import { asUser, requestBill, sentOrder } from './support/api.ts';
import { expect, freshDatabase, signIn, test } from './support/test.ts';
import { pesos, tile } from './support/ui.ts';

freshDatabase();
// Las pruebas siguen el turno de un cajero: abrirlo, cobrar en efectivo y con tarjeta.
test.describe.configure({ mode: 'serial' });

async function billedOrder(table: string, lines: Parameters<typeof sentOrder>[2]) {
  const waiter = await asUser('mesero');
  const orderId = await sentOrder(waiter, table, lines);
  await requestBill(waiter, orderId);
  return orderId;
}

test('sin turno abierto no se puede llegar a confirmar el pago, y abrirlo habilita la cola', async ({ page }) => {
  const orderId = await billedOrder('3', [{ product: 'Papas con Carne Mechada' }, { product: 'Jugo Natural' }]);
  await signIn(page, 'cajero');

  await page.goto(`/caja/cobro/${orderId}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Abre el turno para cobrar' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Confirmar pago y cerrar pedido' })).toHaveCount(0);

  await page.getByLabel('Fondo inicial en efectivo (CLP)').fill('20000');
  await page.getByRole('button', { name: 'Abrir turno' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Cobrar mesa 3' })).toBeVisible();
  await expect(page.getByText('Efectivo esperado', { exact: true }).locator('..')).toContainText(pesos(20000));
});

test('cobra en efectivo con vuelto y el pedido sale de la cola', async ({ page }) => {
  await signIn(page, 'cajero');
  await page.goto('/caja');
  // La cuenta se puede imprimir desde la cola, sin entrar al cobro.
  await page.getByRole('listitem').filter({ has: page.getByRole('link', { name: 'Cobrar mesa 3' }) }).last().getByRole('button', { name: 'Imprimir cuenta' }).click();
  const preview = page.getByRole('dialog', { name: 'Imprimir pedido' });
  await expect(preview.getByRole('button', { name: 'Imprimir / Guardar como PDF' })).toBeEnabled();
  await preview.getByRole('button', { name: 'Cerrar ventana' }).click();
  await expect(preview).toBeHidden();
  await page.getByRole('link', { name: 'Cobrar mesa 3' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Cobrar mesa 3' })).toBeVisible();

  const payment = page.getByRole('form', { name: 'Registrar el pago' });
  await expect(payment.getByRole('button', { name: 'Efectivo' })).toHaveAttribute('aria-pressed', 'true');
  await expect(payment).toContainText(pesos(12700));
  const confirm = payment.getByRole('button', { name: 'Confirmar pago y cerrar pedido' });
  await expect(confirm).toBeDisabled();

  // Con menos efectivo del que corresponde no deja cobrar.
  // El cobro parte con el 10 % elegido, igual que la cuenta impresa; el cliente puede no dejar propina.
  await expect(payment.getByRole('button', { name: /^10 %/ })).toHaveAttribute('aria-pressed', 'true');
  await payment.getByRole('button', { name: 'Sin propina' }).click();
  await payment.getByLabel('Efectivo recibido (CLP)').fill('10000');
  await expect(payment.getByText('El efectivo recibido no cubre el total.')).toBeVisible();
  await expect(confirm).toBeDisabled();

  await payment.getByLabel('Efectivo recibido (CLP)').fill('15000');
  await expect(payment.getByText('Vuelto', { exact: true }).locator('..')).toContainText(pesos(2300));
  await confirm.click();

  const receipt = page.getByRole('status').filter({ hasText: 'Pago registrado' });
  await expect(receipt).toContainText('Mesa 3');
  await expect(receipt).toContainText(pesos(2300));
  await page.getByRole('link', { name: 'Volver a la cola' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Cola de cobros' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Cobrar mesa 3' })).toHaveCount(0);
});

test('cobra con tarjeta y 10 % de propina, y un doble clic no duplica el pago', async ({ page }) => {
  const orderId = await billedOrder('4', [{ product: 'Schop Artesanal 500cc', quantity: 2 }]);
  await signIn(page, 'cajero');
  await page.goto('/caja');
  await page.getByRole('link', { name: 'Cobrar mesa 4' }).click();

  const payment = page.getByRole('form', { name: 'Registrar el pago' });
  await payment.getByRole('button', { name: /^10 %/ }).click();
  await payment.getByRole('button', { name: 'Crédito' }).click();
  await expect(payment.getByText('Total a cobrar').locator('..')).toContainText(pesos(9900));
  await expect(payment.getByLabel('Efectivo recibido (CLP)')).toHaveCount(0);

  await payment.getByRole('button', { name: 'Confirmar pago y cerrar pedido' }).dblclick();
  await expect(page.getByRole('status').filter({ hasText: 'Pago registrado' })).toContainText(pesos(9900));

  // Un solo pago en la base, con la propina y el medio elegidos.
  const cashier = await asUser('cajero');
  const { data, error } = await cashier.from('payments').select('amount, tip_at_payment, payment_method, status').eq('order_id', orderId);
  expect(error).toBeNull();
  expect(data).toEqual([{ amount: 9900, tip_at_payment: 900, payment_method: 'CREDIT', status: 'COMPLETED' }]);
});

test('el turno suma los dos cobros y el efectivo esperado solo el efectivo', async ({ page }) => {
  await signIn(page, 'cajero');
  await page.goto('/caja/turno');
  await expect(page.getByRole('heading', { level: 1, name: 'Turno' })).toBeVisible();
  // 12.700 en efectivo + 9.900 con tarjeta (propina incluida).
  await expect(tile(page, 'Cobrado en el turno')).toContainText(pesos(22600));
  await expect(tile(page, 'Efectivo esperado')).toContainText(pesos(32700));
  await expect(tile(page, 'Fondo inicial')).toContainText(pesos(20000));
});
