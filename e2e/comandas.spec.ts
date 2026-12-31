import { asUser, openShift, sentOrder } from './support/api.ts';
import { expect, freshDatabase, openAs, test } from './support/test.ts';

freshDatabase();

test('Caja imprime la comanda de cada envío, y un producto agregado después sale solo', async ({ browser }) => {
  await openShift(await asUser('cajero'), 20000);
  const cashier = await openAs(browser, 'cajero', { width: 1280, height: 800 }, async (_page, context) => {
    // Impresión de mentira: guarda el texto de lo que habría salido en el papel.
    await context.addInitScript(() => {
      const printed: string[] = [];
      (window as unknown as { __printed: string[] }).__printed = printed;
      window.print = () => { printed.push(document.getElementById('order-print-root')?.textContent ?? ''); };
    });
  });
  const page = cashier.page;
  const printed = () => page.evaluate(() => (window as unknown as { __printed: string[] }).__printed);
  const avisos = page.getByRole('status', { name: 'Avisos' });
  const kitchen = page.getByRole('article', { name: 'Cocina, mesa 4' });
  try {
    await page.goto('/caja/comandas');
    await expect(page.getByRole('heading', { level: 1, name: 'Comandas' })).toBeVisible();

    const waiter = await asUser('mesero');
    const orderId = await sentOrder(waiter, '4', [{ product: 'Papas con Carne Mechada' }]);
    await expect(avisos).toContainText('Mesa 4: comanda por imprimir', { timeout: 20_000 });
    await kitchen.getByRole('button', { name: 'Imprimir' }).click();
    await expect(kitchen.getByRole('button', { name: 'Reimprimir' })).toBeVisible();

    // Se agrega otro producto al mismo pedido y se envía.
    const { data: product } = await waiter.from('products').select('id').eq('name', 'Pescado del Día').single();
    const itemId = crypto.randomUUID();
    await waiter.rpc('add_order_item', { p_order_id: orderId, p_product_id: product!.id, p_quantity: 1, p_notes: '', p_modifier_ids: [], p_item_id: itemId });
    const { error } = await waiter.rpc('send_order_items', { p_order_id: orderId, p_request_id: crypto.randomUUID(), p_item_ids: [itemId] });
    expect(error).toBeNull();

    const fresh = kitchen.filter({ has: page.getByRole('button', { name: 'Imprimir', exact: true }) });
    await expect(fresh).toContainText('Pescado del Día', { timeout: 20_000 });
    await expect(fresh).not.toContainText('Papas con Carne Mechada');
    await fresh.getByRole('button', { name: 'Imprimir' }).click();
    await expect(kitchen.getByRole('button', { name: 'Reimprimir' })).toHaveCount(2);

    const tickets = await printed();
    expect(tickets).toHaveLength(2);
    expect(tickets[1]).toContain('Pescado del Día');
    expect(tickets[1]).not.toContain('Papas con Carne Mechada');
  } finally { await cashier.context.close(); }
});
