import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const source = readFileSync(new URL('../src/features/printing/tickets.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const { toTicket, splitTickets } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const row = (id, patch = {}) => ({
  id, order_id: 'o1', destination: 'KITCHEN', status: 'PENDING', created_at: '2026-12-30T20:00:00Z', orders: { status: 'OPEN' },
  payload: { table_number: '4', zone: 'Salón', sent_at: '2026-12-30T20:00:00Z', sent_by: 'w1',
    items: [{ id: 'i1', name: 'Pescado', quantity: 2, unit_price: 9000, notes: ' sin sal ', modifiers: [{ name: 'A punto', extra_price: 0 }] }] },
  ...patch,
});

test('a ticket keeps what was sent: table, items, options and notes', () => {
  const ticket = toTicket(row('a'));
  assert.equal(ticket.tableNumber, '4');
  assert.deepEqual(ticket.items, [{ id: 'i1', name: 'Pescado', quantity: 2, notes: 'sin sal', extras: ['A punto'], cancelledUnits: 0 }]);
  assert.equal(ticket.printed, false);
  assert.equal(ticket.cancelled, false);
});

test('rows that are not a kitchen or bar ticket with items are ignored', () => {
  assert.equal(toTicket(row('a', { destination: 'RECEIPT' })), null);
  assert.equal(toTicket(row('a', { payload: null })), null);
  assert.equal(toTicket(row('a', { payload: { items: [] } })), null);
});

test('a line cancelled after sending is marked, and a ticket with nothing left is cancelled', () => {
  const ticket = toTicket(row('a'), new Map([['i1', 0]]));
  assert.equal(ticket.items[0].cancelledUnits, 2);
  assert.equal(ticket.cancelled, true);
  const some = toTicket(row('a'), new Map([['i1', 1]]));
  assert.deepEqual([some.items[0].quantity, some.items[0].cancelledUnits, some.cancelled], [1, 1, false]);
});

test('pending go oldest first; printed and cancelled go apart, newest first', () => {
  const at = minute => ({ ...row('x').payload, sent_at: `2026-12-30T20:0${minute}:00Z` });
  const tickets = [
    row('late', { payload: at(3) }), row('early', { payload: at(1) }),
    row('printed', { status: 'PRINTED', payload: at(2) }), row('void', { orders: { status: 'CANCELLED' }, payload: at(4) }),
    row('paid', { orders: { status: 'CLOSED' }, payload: at(5) }),
  ].map(item => toTicket(item));
  const { pending, done } = splitTickets(tickets);
  assert.deepEqual(pending.map(ticket => ticket.id), ['early', 'late', 'paid']);
  assert.deepEqual(done.map(ticket => ticket.id), ['void', 'printed']);
});
