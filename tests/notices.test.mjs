import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const source = readFileSync(new URL('../src/features/orders/notices.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const { boardNotices, createOwnActions, createNoticeList, dispatchedLines, markOwnAction, ownActions } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const order = (id, patch = {}) => ({
  order_id: id, table_id: `table-${id}`, table_number: id, zone: 'Salón', table_status: 'OCCUPIED', waiter_id: 'waiter', waiter_name: 'Mateo',
  created_at: '2026-12-11T20:00:00Z', subtotal: 0, total_amount: 0, items_pending: 0, items_sent: 0, items_served: 0, oldest_pending_at: null,
  bill_requested: false, bill_requested_at: null, ...patch,
});
const caja = { space: 'caja', userId: 'cashier' };
const salon = { space: 'salon', userId: 'waiter' };

test('the first load never notifies', () => {
  const board = [order('4', { bill_requested: true, bill_requested_at: '2026-12-11T20:05:00Z' }), order('2', { items_sent: 2 })];
  assert.deepEqual(boardNotices(null, board, caja), []);
  assert.deepEqual(boardNotices(null, board, salon), []);
});

test('Caja is told when a bill is requested', () => {
  const before = [order('4', { items_served: 1 }), order('5')];
  const after = [order('4', { items_served: 1, bill_requested: true, bill_requested_at: '2026-12-11T20:05:00Z' }), order('5')];
  const notices = boardNotices(before, after, caja);
  assert.equal(notices.length, 1);
  assert.equal(notices[0].text, 'La mesa 4 pidió la cuenta');
  assert.equal(notices[0].kind, 'bill');
  assert.equal(notices[0].orderId, '4');
  assert.equal(notices[0].tableId, 'table-4');
});

test('an unchanged bill, a bill that was already requested and a closed order do not notify', () => {
  const billed = order('4', { bill_requested: true, bill_requested_at: '2026-12-11T20:05:00Z' });
  assert.deepEqual(boardNotices([billed], [{ ...billed, total_amount: 500 }], caja), []);
  assert.deepEqual(boardNotices([billed], [], caja), []);
  assert.deepEqual(boardNotices([order('4')], [order('4')], caja), []);
});

test('an order that shows up already billed notifies, and a renewed request after going back to occupied notifies again with a new id', () => {
  const first = boardNotices([order('1')], [order('1'), order('4', { bill_requested: true, bill_requested_at: 'a' })], caja);
  assert.deepEqual(first.map(notice => notice.text), ['La mesa 4 pidió la cuenta']);
  const back = order('4');
  const again = boardNotices([back], [order('4', { bill_requested: true, bill_requested_at: 'b' })], caja);
  assert.equal(again.length, 1);
  assert.notEqual(again[0].id, first[0].id);
});

test('the same change read twice gives the same id, so the list shows it only once', () => {
  const before = [order('4')];
  const after = [order('4', { bill_requested: true, bill_requested_at: 'a' })];
  const [one] = boardNotices(before, after, caja);
  const [two] = boardNotices(before, after, caja);
  assert.equal(one.id, two.id);
  const list = createNoticeList();
  assert.equal(list.add([one]).length, 1);
  assert.equal(list.add([two]).length, 0);
  assert.equal(list.get().length, 1);
  list.dismiss(one.id);
  assert.equal(list.get().length, 0);
  // Cerrado el aviso, el mismo cambio no vuelve a entrar.
  assert.equal(list.add([two]).length, 0);
});

test('Caja is told when a table is opened and when there is a ticket to print', () => {
  assert.deepEqual(boardNotices([], [order('7', { items_pending: 1 })], caja).map(notice => notice.text), ['Se abrió la mesa 7 (Mateo)']);
  assert.deepEqual(boardNotices([], [order('7', { items_sent: 1 })], caja).map(notice => notice.kind), ['sent']);
  const more = boardNotices([order('7', { items_sent: 1, items_pending: 1 })], [order('7', { items_sent: 2 })], caja);
  assert.deepEqual(more.map(notice => notice.text), ['Mesa 7: comanda por imprimir']);
  // Agregar sin enviar no avisa.
  assert.deepEqual(boardNotices([order('7')], [order('7', { items_pending: 2 })], caja), []);
  // El salón no recibe avisos de apertura.
  assert.deepEqual(boardNotices([], [order('7')], salon), []);
});

test('a requested bill is not pushed out of the list by newer notices', () => {
  const list = createNoticeList(2);
  const notice = (id, kind) => ({ id, kind, orderId: id, tableId: id, text: id });
  list.add([notice('a', 'bill'), notice('b', 'opened'), notice('c', 'sent')]);
  assert.deepEqual(list.get().map(item => item.id), ['a', 'c']);
});

test('Salón is told only about sent orders of its own tables', () => {
  const before = [order('2', { items_pending: 2 }), order('3', { items_pending: 1, waiter_id: 'someone-else' })];
  const after = [order('2', { items_sent: 2 }), order('3', { items_sent: 1, waiter_id: 'someone-else' })];
  const notices = boardNotices(before, after, salon);
  assert.deepEqual(notices.map(notice => notice.text), ['Pedido de la mesa 2 enviado']);
  assert.equal(notices[0].kind, 'sent');
  assert.deepEqual(boardNotices(before, after, { space: 'salon', userId: 'nobody' }), []);
  assert.deepEqual(boardNotices(before, after, { space: 'salon', userId: undefined }), []);
});

test('Salón ignores changes that are not a dispatch', () => {
  const base = order('2', { items_pending: 1, items_sent: 1 });
  // Agregar un producto, quitar uno pendiente, servir y cobrar no son un envío.
  assert.deepEqual(boardNotices([base], [{ ...base, items_pending: 2 }], salon), []);
  assert.deepEqual(boardNotices([base], [{ ...base, items_pending: 0 }], salon), []);
  assert.deepEqual(boardNotices([base], [{ ...base, items_sent: 0, items_served: 1 }], salon), []);
  assert.deepEqual(boardNotices([base], [], salon), []);
  // Un pedido que aparece ya enviado (sin lectura anterior de ese pedido) tampoco avisa.
  assert.deepEqual(boardNotices([], [order('9', { items_sent: 3 })], salon), []);
  assert.equal(dispatchedLines(order('x', { items_sent: 2, items_served: 3, items_pending: 4 })), 5);
});

test('Salón is told about each new dispatch, with a different id', () => {
  const a = boardNotices([order('2', { items_pending: 2 })], [order('2', { items_sent: 2 })], salon);
  const b = boardNotices([order('2', { items_sent: 2, items_pending: 1 })], [order('2', { items_sent: 3 })], salon);
  assert.equal(a.length, 1); assert.equal(b.length, 1);
  assert.notEqual(a[0].id, b[0].id);
});

test('what this device did itself is claimed once and expires', () => {
  let now = 1_000;
  const own = createOwnActions(() => now, 30_000);
  assert.equal(own.take('sent', 'o1'), false);
  own.mark('sent', 'o1');
  assert.equal(own.take('bill', 'o1'), false);
  assert.equal(own.take('sent', 'o1'), true);
  assert.equal(own.take('sent', 'o1'), false);
  own.mark('sent', 'o2'); now += 30_001;
  assert.equal(own.take('sent', 'o2'), false);
  own.mark('bill', 'o3'); own.unmark('bill', 'o3');
  assert.equal(own.take('bill', 'o3'), false);
});

test('markOwnAction uses the shared registry and returns how to undo it', () => {
  const undo = markOwnAction('sent', 'shared');
  undo();
  assert.equal(ownActions.take('sent', 'shared'), false);
  markOwnAction('sent', 'shared');
  assert.equal(ownActions.take('sent', 'shared'), true);
});

test('the list keeps only the newest notices and tells subscribers', () => {
  const list = createNoticeList(2);
  let changes = 0; const stop = list.subscribe(() => changes++);
  const notice = id => ({ id, kind: 'bill', orderId: id, tableId: id, text: id });
  list.add([notice('a'), notice('b'), notice('c')]);
  assert.deepEqual(list.get().map(item => item.id), ['b', 'c']);
  list.clear();
  assert.equal(list.get().length, 0);
  assert.equal(list.add([notice('a')]).length, 1);
  stop(); list.add([notice('z')]);
  assert.equal(changes, 3);
});
