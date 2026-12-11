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

const { hourBars, hourLabel, visibleAlerts, alertAction } =
  await import(dataUrl(compile('../src/features/dashboard/model.ts').replace(/'\.\.\/\.\.\/lib\/format'/, `'${formatUrl}'`)));

test('hour bars fill the hours without sales between the first and the last', () => {
  const bars = hourBars([{ hour: 13, amount: 5000, count: 2 }, { hour: 15, amount: 3000, count: 1 }]);
  assert.deepEqual(bars.map(bar => bar.hour), [9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22]);
  assert.deepEqual(bars.find(bar => bar.hour === 14), { hour: 14, amount: 0, count: 0 });
  assert.equal(bars.find(bar => bar.hour === 15).amount, 3000);
});
test('hour bars widen the range for early or late sales and cope with no sales', () => {
  const wide = hourBars([{ hour: 7, amount: 100, count: 1 }, { hour: 23, amount: 100, count: 1 }]);
  assert.equal(wide[0].hour, 7);
  assert.equal(wide.at(-1).hour, 23);
  assert.equal(wide.length, 17);
  const empty = hourBars([]);
  assert.equal(empty.length, 14);
  assert.ok(empty.every(bar => bar.amount === 0));
  assert.equal(hourLabel(9), '09:00');
});
test('an empty order that is also stale is listed once, as the empty order', () => {
  const alert = (type, entity_id) => ({ type, severity: 'warning', message_key: type.toLowerCase(), entity_id, params: {} });
  const list = [alert('STALE_ORDER', 'a'), alert('EMPTY_ORDER', 'a'), alert('STALE_ORDER', 'b')];
  assert.deepEqual(visibleAlerts(list).map(item => `${item.type}:${item.entity_id}`), ['EMPTY_ORDER:a', 'STALE_ORDER:b']);
});
test('alert actions lead to the table, the menu, the closings or the cancellations', () => {
  const alert = (type, params = {}) => ({ type, severity: 'info', message_key: '', entity_id: null, params });
  assert.deepEqual(alertAction(alert('EMPTY_ORDER', { table_id: 't1' })), { label: 'Ver pedido', to: '/salon/mesas/t1' });
  assert.deepEqual(alertAction(alert('STALE_ORDER', { table_id: 't2' })), { label: 'Ver pedido', to: '/salon/mesas/t2' });
  assert.deepEqual(alertAction(alert('TABLE_MISMATCH', { table_id: 't3' })), { label: 'Revisar mesa', to: '/salon/mesas/t3' });
  assert.equal(alertAction(alert('EMPTY_ORDER')), null);
  assert.equal(alertAction(alert('UNAVAILABLE_PRODUCTS')).to, '/admin/carta');
  assert.equal(alertAction(alert('SHIFT_DIFFERENCE')).to, '/admin/ventas?tab=cierres');
  assert.equal(alertAction(alert('CANCELLATIONS_TODAY')).to, '/admin/ventas?tab=anulaciones');
});
