import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const compile = path => ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const dataUrl = code => `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;
const formatUrl = dataUrl(compile('../src/lib/format.ts'));
const dashboardUrl = dataUrl(compile('../src/features/dashboard/model.ts').replace(/'\.\.\/\.\.\/lib\/format'/, `'${formatUrl}'`));
const { parseStaleHours, staleHoursText, mergeSettings, settingsError, validRestaurantName, NOT_UPDATED } =
  await import(dataUrl(compile('../src/features/settings/model.ts').replace(/'\.\.\/dashboard\/model'/, `'${dashboardUrl}'`)));

test('stale order hours must be whole numbers from 1 to 168', () => {
  for (const [text, expected] of [['4', 4], [' 12 ', 12], ['1', 1], ['168', 168], ['0', null], ['169', null], ['2.5', null], ['', null], ['  ', null], ['abc', null], ['-3', null]]) assert.equal(parseStaleHours(text), expected, `"${text}"`);
});
test('the field starts with the saved hours or with the default of 4', () => {
  assert.equal(staleHoursText({ stale_order_hours: 8 }), '8');
  assert.equal(staleHoursText({}), '4');
  assert.equal(staleHoursText(null), '4');
  assert.equal(staleHoursText({ stale_order_hours: 500 }), '4');
});
test('saving the hours keeps every other key of the settings', () => {
  assert.deepEqual(mergeSettings({ stale_order_hours: 4, otra_clave: { a: 1 } }, 10), { stale_order_hours: 10, otra_clave: { a: 1 } });
  assert.deepEqual(mergeSettings({}, 6), { stale_order_hours: 6 });
  assert.deepEqual(mergeSettings(null, 6), { stale_order_hours: 6 });
  assert.deepEqual(mergeSettings([1, 2], 6), { stale_order_hours: 6 });
});
test('an update that touched no row is reported as not saved, never as success', () => {
  assert.match(settingsError(new Error(NOT_UPDATED)), /No se guardó nada/);
  assert.match(settingsError({ code: '42501' }), /No se guardó nada/);
  assert.match(settingsError({ code: '23514' }), /1 y 168/);
  assert.match(settingsError({ code: 'XX' }), /No pudimos confirmar/);
});
test('the restaurant name needs text and at most 100 characters', () => {
  assert.equal(validRestaurantName('Restaurante Piloto'), true);
  assert.equal(validRestaurantName('   '), false);
  assert.equal(validRestaurantName('a'.repeat(101)), false);
});
