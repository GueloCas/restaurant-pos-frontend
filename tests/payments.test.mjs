import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const source = readFileSync(new URL('../src/features/payments/model.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const { validPesos, paymentError } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

test('CLP validation accepts zero and whole amounts, rejects fractions and invalid values', () => {
  for (const value of [0, 100, 1000000000000]) assert.equal(validPesos(value), true);
  for (const value of [-1, 0.5, NaN, Infinity, -Infinity, 1000000000001]) assert.equal(validPesos(value), false);
});
test('payment errors give actionable messages for stale balances and unsent items', () => {
  assert.match(paymentError({ message: 'ORDER_CHANGED' }), /Actualiza la mesa/);
  assert.match(paymentError({ message: 'UNSENT_ITEMS' }), /Envía las comandas/);
  assert.match(paymentError({ message: 'INSUFFICIENT_CASH' }), /no alcanza/);
  assert.match(paymentError({ message: 'ORDER_NOT_OPEN' }), /ya no está abierto/);
});
test('unknown errors do not reveal database messages or promise an unconfirmed payment', () => {
  const message = paymentError({ message: 'private database exception' });
  assert.equal(message.includes('private database'), false);
  assert.match(message, /No pudimos confirmar/);
  assert.equal(paymentError(null), message);
});

const { chargeBlocker, waitStart, tipAmount, paymentTotals, suggestedTip } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

test('orders with unsent or no products cannot be charged', () => {
  const lines = (items_pending, items_sent, items_served) => ({ items_pending, items_sent, items_served });
  assert.equal(chargeBlocker(lines(0, 0, 0), 0), 'empty');
  assert.equal(chargeBlocker(lines(1, 2, 0), 5000), 'pending');
  assert.equal(chargeBlocker(lines(1, 0, 0), 5000), 'pending');
  assert.equal(chargeBlocker(lines(0, 1, 0), 0), 'empty');
  assert.equal(chargeBlocker(lines(0, 0, 2), 5000), null);
});
test('the wait starts when the bill was requested, falling back to the order opening', () => {
  const order = { bill_requested: true, bill_requested_at: '2026-12-09T20:00:00Z', created_at: '2026-12-09T19:00:00Z' };
  assert.deepEqual(waitStart(order), { from: order.bill_requested_at, sinceBill: true });
  assert.deepEqual(waitStart({ ...order, bill_requested_at: null }), { from: order.created_at, sinceBill: false });
  assert.deepEqual(waitStart({ ...order, bill_requested: false }), { from: order.created_at, sinceBill: false });
});
test('tip options: none, ten percent rounded to pesos and a free whole amount', () => {
  assert.equal(suggestedTip(12345), 1235);
  assert.equal(tipAmount('none', '999', 10000), 0);
  assert.equal(tipAmount('ten', '', 12900), 1290);
  assert.equal(tipAmount('custom', '1500', 10000), 1500);
  for (const value of ['', '  ', '-1', '10.5', 'abc']) assert.equal(tipAmount('custom', value, 10000), null);
});
test('cash needs enough money and returns the change; other methods only need a balance', () => {
  const base = { subtotal: 12900, tip: 0, paid: 0, cash: true, received: '20000' };
  assert.deepEqual(paymentTotals(base), { balance: 12900, received: 20000, change: 7100, ready: true });
  assert.equal(paymentTotals({ ...base, received: '12000' }).ready, false);
  assert.equal(paymentTotals({ ...base, received: '' }).ready, false);
  assert.deepEqual(paymentTotals({ ...base, cash: false, tip: 1290 }), { balance: 14190, received: null, change: null, ready: true });
  assert.equal(paymentTotals({ ...base, paid: 12900 }).ready, false);
  assert.equal(paymentTotals({ ...base, tip: null }).balance, null);
});
