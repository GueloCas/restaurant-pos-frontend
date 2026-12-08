import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const source = readFileSync(new URL('../src/features/orders/model.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const { validCancellationReason, cancelOrderError, cancellationReasonLimit } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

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
