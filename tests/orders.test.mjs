import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const source = readFileSync(new URL('../src/features/orders/model.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const model = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
const { validCancellationReason, cancelOrderError, cancellationReasonLimit } = model;

test('cancellation reason must be a bounded nonempty text', () => {
  assert.equal(validCancellationReason('  Mesa abierta por error  '), true);
  assert.equal(validCancellationReason('x'.repeat(cancellationReasonLimit)), true);
  for (const reason of ['', '   ', 'ab', '  ab  ', 'x'.repeat(cancellationReasonLimit + 1)]) assert.equal(validCancellationReason(reason), false);
});
test('cancellation errors explain payments, stale orders and permissions', () => {
  assert.match(cancelOrderError({ message: 'Refund payments before cancellation' }), /pagos registrados/);
  assert.match(cancelOrderError({ message: 'Finalized orders are immutable', code: '42501' }), /ya no está abierto/);
  assert.match(cancelOrderError({ code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' }), /ya no está abierto/);
  assert.match(cancelOrderError({ code: '42501', message: 'new row violates row-level security policy' }), /no tiene permiso/);
});
test('unknown cancellation errors do not reveal database messages', () => {
  const message = cancelOrderError({ message: 'private database exception' });
  assert.doesNotMatch(message, /private database/);
  assert.match(message, /Actualiza la mesa/);
});

const group = (id, min, max) => ({ id, name: id, min_selections: min, max_selections: max });
const modifiers = [
  { id: 'jugoso', group_id: 'punto', extra_price: 0 },
  { id: 'punto', group_id: 'punto', extra_price: 0 },
  { id: 'huevo', group_id: 'extras', extra_price: 1000 },
  { id: 'tocino', group_id: 'extras', extra_price: 1500 },
  { id: 'queso', group_id: 'extras', extra_price: 800 },
];

test('menu search ignores accents and combines with the category', () => {
  const products = [{ name: 'Pescado del Día', category_id: 'a' }, { name: 'Jugo Natural', category_id: 'b' }];
  assert.equal(model.filterProducts(products, '  dia ', '').length, 1);
  assert.equal(model.filterProducts(products, 'dia', 'b').length, 0);
  assert.equal(model.filterProducts(products, '', '').length, 2);
});
test('modifier selection respects single choice, maximums and required groups', () => {
  const point = group('punto', 1, 1);
  const extras = group('extras', 0, 2);
  assert.deepEqual(model.toggleModifier(['jugoso'], 'punto', point, modifiers), ['punto']);
  assert.deepEqual(model.toggleModifier(['huevo', 'tocino'], 'queso', extras, modifiers), ['huevo', 'tocino']);
  assert.deepEqual(model.toggleModifier(['huevo'], 'huevo', extras, modifiers), []);
  assert.equal(model.validSelection([point, extras], modifiers, []), false);
  assert.equal(model.validSelection([point, extras], modifiers, ['jugoso', 'huevo']), true);
  assert.equal(model.estimatedTotal(8900, modifiers, ['huevo', 'tocino'], 2), 22800);
  assert.deepEqual(model.productGroups('p', [{ product_id: 'p', modifier_group_id: 'extras' }, { product_id: 'x', modifier_group_id: 'punto' }], [point, extras]), [extras]);
  assert.equal(model.validQuantity(99), true);
  for (const value of [0, 100, 1.5, NaN]) assert.equal(model.validQuantity(value), false);
});
test('order lines include extras and separate pending from cancelled', () => {
  const lines = model.lineViews([
    { id: '1', product_id: 'p', quantity: 2, unit_price: 1000, notes: null, status: 'PENDING', cancelled_at: null },
    { id: '2', product_id: 'x', quantity: 1, unit_price: 500, notes: null, status: 'PENDING', cancelled_at: '2026-12-09T00:00:00Z' },
  ], [{ id: 'e', order_item_id: '1', name: 'Huevo', extra_price: 200 }], [{ id: 'p', name: 'Lomo' }]);
  assert.equal(lines[0].total, 2400);
  assert.equal(lines[0].name, 'Lomo');
  assert.equal(lines[1].name, 'Producto');
  assert.deepEqual(model.pendingLines(lines).map(line => line.id), ['1']);
});
test('only the assigned waiter or a supervisor can edit an order', () => {
  assert.equal(model.canEditOrder({ own: true, others: false }, 'me', 'me'), true);
  assert.equal(model.canEditOrder({ own: true, others: false }, 'me', 'other'), false);
  assert.equal(model.canEditOrder({ own: true, others: false }, 'me', null), false);
  assert.equal(model.canEditOrder({ own: true, others: true }, 'me', 'other'), true);
});
test('order action errors are translated and never raw', () => {
  assert.match(model.orderError('add', { message: 'PRODUCT_UNAVAILABLE' }), /se agotó/);
  assert.match(model.orderError('send', { message: 'PRODUCT_UNAVAILABLE' }), /entre los pendientes/);
  assert.match(model.orderError('send', { message: 'PENDING_ITEMS_CHANGED' }), /cambiaron/);
  assert.match(model.orderError('serve', { code: '42501', message: 'row-level security' }), /no puede modificar/);
  assert.match(model.orderError('open', { message: 'TABLE_NOT_AVAILABLE' }), /no está disponible/);
  for (const action of ['open', 'add', 'change', 'send', 'serve']) assert.doesNotMatch(model.orderError(action, { message: 'private exception' }), /private/);
});

const row = (id, extra = {}) => ({ order_id: id, waiter_id: 'me', table_status: 'OCCUPIED', items_pending: 0, items_sent: 1, items_served: 0, total_amount: 1000, oldest_pending_at: null, ...extra });

test('my tables filters by waiter and keeps the database order', () => {
  const board = [row('b', { waiter_id: 'other' }), row('a'), row('c', { waiter_id: null })];
  assert.deepEqual(model.visibleOrders(board, 'me', false).map(order => order.order_id), ['a']);
  assert.deepEqual(model.visibleOrders(board, 'me', true).map(order => order.order_id), ['b', 'a', 'c']);
});
test('unsent products alert only after five minutes', () => {
  const now = new Date('2026-12-09T20:00:00Z');
  const board = [
    row('old', { items_pending: 1, oldest_pending_at: '2026-12-09T19:54:00Z' }),
    row('recent', { items_pending: 1, oldest_pending_at: '2026-12-09T19:55:00Z' }),
    row('none'),
  ];
  assert.deepEqual(model.staleUnsent(board, now).map(order => order.order_id), ['old']);
});
test('a changed or new order stays marked until it is seen', () => {
  const board = [row('a')];
  assert.equal(model.changedOrders(board, null).size, 0);
  const seen = model.nextSeen(board, null);
  assert.equal(model.changedOrders(board, seen).size, 0);
  const later = [row('a', { table_status: 'BILL_REQUESTED' }), row('new')];
  const kept = model.nextSeen(later, seen);
  assert.deepEqual([...model.changedOrders(later, kept)], ['a', 'new']);
  assert.deepEqual(model.nextSeen([], kept), {});
});
test('route ids must be uuids', () => {
  assert.equal(model.isUuid('70000000-0000-4000-8000-000000000001'), true);
  assert.equal(model.isUuid('7'), false);
});
