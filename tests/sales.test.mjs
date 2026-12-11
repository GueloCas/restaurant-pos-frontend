import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const source = readFileSync(new URL('../src/features/sales/model.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const { chileToday, validSalesRange } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
test('sales dates follow Chile day rather than browser or UTC day', () => {
  assert.equal(chileToday(new Date('2026-10-19T02:30:00Z')), '2026-10-18');
  assert.equal(chileToday(new Date('2026-06-19T03:30:00Z')), '2026-06-18');
});
test('sales ranges validate calendar dates, ordering and maximum duration', () => {
  assert.equal(validSalesRange('2026-10-19', '2026-10-19'), true);
  assert.equal(validSalesRange('2024-02-29', '2024-03-01'), true);
  for (const [from, to] of [['', '2026-10-19'], ['2026-02-30', '2026-03-01'], ['2026-10-19', '2026-10-18'], ['2024-01-01', '2026-01-01']]) assert.equal(validSalesRange(from, to), false);
});

const more = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
test('a Chilean day starts at midnight Chile time, in summer and in winter', () => {
  assert.equal(more.chileDayStart('2026-12-10').toISOString(), '2026-12-10T03:00:00.000Z');
  assert.equal(more.chileDayStart('2026-06-10').toISOString(), '2026-06-10T04:00:00.000Z');
});
test('a day range ends where the next day begins, also across the clock change', () => {
  assert.deepEqual(more.chileRange('2026-12-10', '2026-12-10'), { start: '2026-12-10T03:00:00.000Z', end: '2026-12-11T03:00:00.000Z' });
  assert.deepEqual(more.chileRange('2026-12-09', '2026-12-10'), { start: '2026-12-09T03:00:00.000Z', end: '2026-12-11T03:00:00.000Z' });
  // El primer sábado de abril, a medianoche, Chile pasa al horario de invierno: ese sábado dura 25 horas.
  const april = more.chileRange('2026-04-04', '2026-04-04');
  assert.equal((Date.parse(april.end) - Date.parse(april.start)) / 3_600_000, 25);
  // El primer sábado de septiembre pasa al de verano: el domingo siguiente dura 23 horas.
  const september = more.chileRange('2026-09-06', '2026-09-06');
  assert.equal((Date.parse(september.end) - Date.parse(september.start)) / 3_600_000, 23);
});
test('pages hold 20 rows and there is always at least one page', () => {
  assert.equal(more.pageCount(0), 1);
  assert.equal(more.pageCount(20), 1);
  assert.equal(more.pageCount(21), 2);
});
