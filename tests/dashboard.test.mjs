import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const compile = path => ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const dataUrl = code => `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;
const formatUrl = dataUrl(compile('../src/lib/format.ts'));
const { money } = await import(formatUrl);
const { activityText, alertText, dashboardError, staleOrderHours, validStaleOrderHours } =
  await import(dataUrl(compile('../src/features/dashboard/model.ts').replace(/'\.\.\/\.\.\/lib\/format'/, `'${formatUrl}'`)));

const now = new Date('2026-12-08T20:00:00Z');
const alert = (message_key, params = {}) => alertText({ type: '', severity: 'info', message_key, entity_id: null, params }, now);

test('order and table alerts name the table and how long it has been open', () => {
  assert.equal(alert('stale_order', { table_number: '4', since: '2026-12-08T14:40:00Z' }), 'La mesa 4 tiene un pedido abierto hace 5 h 20 min.');
  assert.equal(alert('empty_order', { table_number: 'B1', since: '2026-12-08T19:29:00Z' }), 'La mesa B1 tiene un pedido sin productos, abierto hace 31 min.');
  assert.equal(alert('order_on_free_table', { table_number: '2' }), 'La mesa 2 aparece disponible, pero tiene un pedido abierto.');
  assert.equal(alert('table_without_order', {}), 'Una mesa aparece ocupada, pero no tiene un pedido abierto.');
});
test('count and cash alerts agree in number and show the amount without sign', () => {
  assert.equal(alert('unavailable_products', { count: 1 }), 'Hay 1 producto marcado como no disponible.');
  assert.equal(alert('unavailable_products', { count: 3 }), 'Hay 3 productos marcados como no disponibles.');
  assert.equal(alert('cancellations_today', { count: 1 }), 'Hoy se anuló 1 pedido.');
  assert.equal(alert('cancellations_today', { count: 2 }), 'Hoy se anularon 2 pedidos.');
  assert.equal(alert('shift_shortage', { difference: -1500 }), `El último cierre de caja tuvo un faltante de ${money.format(1500)}.`);
  assert.equal(alert('shift_surplus', { difference: 200 }), `El último cierre de caja tuvo un sobrante de ${money.format(200)}.`);
  assert.equal(alert('something_new'), 'Hay una alerta que requiere revisión.');
});

const event = (entity, operation, summary, actor_name = 'Ana') => activityText({ entity, operation, summary, actor_name });

test('activity describes orders and their lines', () => {
  const line = { table_number: '4', product_name: 'Lomo', quantity: 2 };
  assert.equal(event('orders', 'INSERT', { table_number: '4', status: 'OPEN' }), 'Ana abrió un pedido en la mesa 4');
  assert.equal(event('orders', 'UPDATE', { table_number: '4', status: 'CLOSED', previous_status: 'OPEN' }), 'Ana cerró el pedido de la mesa 4');
  assert.equal(event('orders', 'UPDATE', { table_number: '4', status: 'CANCELLED', previous_status: 'OPEN', reason: 'Se fueron' }), 'Ana anuló el pedido de la mesa 4 (motivo: Se fueron)');
  assert.equal(event('orders', 'UPDATE', { table_number: '4', status: 'OPEN', previous_status: 'OPEN' }), 'Ana reasignó el pedido de la mesa 4');
  assert.equal(event('order_items', 'INSERT', line), 'Ana agregó 2 × Lomo en la mesa 4');
  assert.equal(event('order_items', 'UPDATE', { ...line, status: 'SENT', previous_status: 'PENDING' }), 'Ana envió 2 × Lomo de la mesa 4');
  assert.equal(event('order_items', 'UPDATE', { ...line, status: 'SERVED', previous_status: 'SENT' }), 'Ana marcó como servido 2 × Lomo de la mesa 4');
  assert.equal(event('order_items', 'UPDATE', { ...line, status: 'SENT', previous_status: 'SENT', cancelled: true, reason: 'Error' }), 'Ana anuló 2 × Lomo de la mesa 4 (motivo: Error)');
  assert.equal(event('order_items', 'UPDATE', { ...line, status: 'PENDING', previous_status: 'PENDING', previous_quantity: 1 }), 'Ana cambió la cantidad de Lomo de 1 a 2 en la mesa 4');
  assert.equal(event('order_items', 'DELETE', line), 'Ana quitó 2 × Lomo de la mesa 4');
});
test('activity describes money, cash shift and table events', () => {
  assert.equal(event('payments', 'INSERT', { table_number: '4', amount: 2200, method: 'CASH' }), `Ana cobró ${money.format(2200)} en efectivo en la mesa 4`);
  assert.equal(event('payment_refunds', 'INSERT', { table_number: '4', amount: 2200, reason: 'Duplicado' }), `Ana devolvió ${money.format(2200)} de la mesa 4 (motivo: Duplicado)`);
  assert.equal(event('cash_shifts', 'INSERT', { status: 'OPEN', opening_cash: 1000 }), `Ana abrió la caja con un fondo de ${money.format(1000)}`);
  assert.equal(event('cash_shifts', 'UPDATE', { status: 'CLOSED', difference: 0 }), 'Ana cerró la caja sin diferencias');
  assert.equal(event('cash_shifts', 'UPDATE', { status: 'CLOSED', difference: -100 }), `Ana cerró la caja con un faltante de ${money.format(100)}`);
  assert.equal(event('cash_movements', 'INSERT', { kind: 'OUT', amount: 500, reason: 'Hielo' }), `Ana registró un retiro de ${money.format(500)} (motivo: Hielo)`);
  const table = { table_number: '5', previous_number: '5', zone: 'Salón', previous_zone: 'Salón' };
  assert.equal(event('dining_tables', 'UPDATE', { ...table, status: 'BILL_REQUESTED' }), 'Ana pidió la cuenta de la mesa 5');
  assert.equal(event('dining_tables', 'UPDATE', { ...table, zone: 'Terraza', status: 'AVAILABLE' }), 'Ana editó la mesa 5');
  assert.equal(event('dining_tables', 'INSERT', { table_number: '9' }), 'Ana creó la mesa 9');
});
test('activity never shows raw data for unknown events or missing actors', () => {
  assert.equal(event('print_jobs', 'INSERT', {}, null), 'Sistema registró un cambio');
});

test('stale order threshold falls back to 4 hours', () => {
  assert.equal(staleOrderHours({ stale_order_hours: 6 }), 6);
  for (const settings of [{}, null, undefined, [], { stale_order_hours: 0 }, { stale_order_hours: 2.5 }, { stale_order_hours: '6' }, { stale_order_hours: 200 }]) assert.equal(staleOrderHours(settings), 4);
  assert.equal(validStaleOrderHours(168), true);
  assert.equal(validStaleOrderHours(169), false);
});
test('database errors are translated', () => {
  assert.match(dashboardError({ code: '42501', message: 'SUMMARY_FORBIDDEN' }), /no tiene acceso/);
  assert.doesNotMatch(dashboardError({ message: 'relation does not exist' }), /relation/);
});
