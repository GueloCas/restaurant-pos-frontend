import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const source = readFileSync(new URL('../e2e/support/env.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const { assertLocalSupabase } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

test('e2e only accepts a local Supabase URL', () => {
  assert.equal(assertLocalSupabase('http://127.0.0.1:54321'), 'http://127.0.0.1:54321');
  assert.equal(assertLocalSupabase('http://localhost:54321'), 'http://localhost:54321');
});
test('e2e refuses cloud and look-alike hosts', () => {
  for (const url of ['https://abcdefgh.supabase.co', 'http://127.0.0.1.evil.com:54321', 'http://localhost:54321@evil.com', 'https://localhost.example.com', 'http://192.168.1.10:54321']) {
    assert.throws(() => assertLocalSupabase(url), /me niego a correr/, url);
  }
});
test('e2e refuses a missing or malformed URL', () => {
  assert.throws(() => assertLocalSupabase(undefined), /no es válida/);
  assert.throws(() => assertLocalSupabase('no es una url'), /no es válida/);
});
