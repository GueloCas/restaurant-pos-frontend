import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const source = readFileSync(new URL('../src/lib/format.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const { money, time, dateTime, elapsed } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

test('money formats whole Chilean pesos without decimals', () => {
  assert.match(money.format(14900), /^\$\s?14\.900$/);
  assert.match(money.format(0), /^\$\s?0$/);
  assert.match(money.format(1490.6), /^\$\s?1\.491$/);
});
test('a negative amount puts the sign before the currency symbol', () => {
  assert.match(money.format(-1000), /^-\$\s?1\.000$/);
  assert.match(money.format(-1490.6), /^-\$\s?1\.491$/);
  assert.match(money.format(-0.4), /^\$\s?0$/);
  assert.match(money.format(-0), /^\$\s?0$/);
  assert.match(money.format(-1234567), /^-\$\s?1\.234\.567$/);
});
test('dates use Chile time regardless of the device time zone', () => {
  // 2026-12-08 21:05 UTC = 18:05 in Santiago (summer time, UTC-3).
  const instant = new Date('2026-12-08T21:05:00Z');
  // es-CL may use a 12- or 24-hour clock depending on the ICU data; both must show 6:05 PM.
  assert.match(time.format(instant), /^(18:05|0?6:05\s?p\.\s?m\.)$/);
  assert.match(dateTime.format(instant), /^08-12-(20)?26,? (18:05|0?6:05\s?p\.\s?m\.)$/);
});
test('elapsed time reads naturally in Spanish', () => {
  const now = new Date('2026-12-08T21:00:00Z');
  const ago = minutes => new Date(now.getTime() - minutes * 60_000);
  assert.equal(elapsed(ago(0), now), 'recién');
  assert.equal(elapsed(ago(25), now), 'hace 25 min');
  assert.equal(elapsed(ago(60), now), 'hace 1 h');
  assert.equal(elapsed(ago(125), now), 'hace 2 h 5 min');
  assert.equal(elapsed(ago(60 * 24 * 50), now), 'hace 50 d');
  assert.equal(elapsed(ago(25).toISOString(), now), 'hace 25 min');
  assert.equal(elapsed('not a date', now), '');
});
