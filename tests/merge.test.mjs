import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const source = readFileSync(new URL('../src/features/orders/model.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const { groupLines, mergeableLine } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const line = (patch = {}) => ({ id: 'l1', product_id: 'p', quantity: 1, notes: null, status: 'PENDING', cancelled_at: null, ...patch });
const choice = (patch = {}) => ({ quantity: 1, notes: '', modifierIds: [], ...patch });

test('the same pending product adds up', () => {
  assert.equal(mergeableLine([line()], [], 'p', choice())?.id, 'l1');
  const extras = [{ order_item_id: 'l1', modifier_id: 'b' }, { order_item_id: 'l1', modifier_id: 'a' }];
  assert.equal(mergeableLine([line({ notes: 'sin sal' })], extras, 'p', choice({ notes: ' sin sal ', modifierIds: ['a', 'b'] }))?.id, 'l1');
});

test('other options or note, sent, cancelled or full lines stay apart', () => {
  assert.equal(mergeableLine([line()], [], 'p', choice({ notes: 'sin hielo' })), undefined);
  assert.equal(mergeableLine([line()], [], 'p', choice({ modifierIds: ['a'] })), undefined);
  assert.equal(mergeableLine([line()], [{ order_item_id: 'l1', modifier_id: 'a' }], 'p', choice()), undefined);
  assert.equal(mergeableLine([line({ status: 'SENT' })], [], 'p', choice()), undefined);
  assert.equal(mergeableLine([line({ cancelled_at: 'x' })], [], 'p', choice()), undefined);
  assert.equal(mergeableLine([line({ quantity: 99 })], [], 'p', choice()), undefined);
  assert.equal(mergeableLine([line()], [], 'other', choice()), undefined);
});

test('equal lines from different sends are shown as one', () => {
  const view = (id, patch = {}) => ({ id, name: 'Pescado', quantity: 1, total: 7000, extras: [], notes: null, status: 'SERVED', cancelled: false, ...patch });
  const [one, ...rest] = groupLines([view('a'), view('b'), view('c', { status: 'SENT' }), view('d', { notes: 'sin sal' })]);
  assert.deepEqual([one.quantity, one.total, one.parts.map(part => part.id)], [2, 14000, ['a', 'b']]);
  assert.deepEqual(rest.map(line => line.id), ['c', 'd']);
});
