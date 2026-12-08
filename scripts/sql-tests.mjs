// Corre las pruebas SQL de supabase/tests/ contra la base LOCAL (contenedor de `npm run db:start`).
// Cada archivo va en una sola transacción (psql -1) y se deshace solo; no deja datos.
// Uso: npm run db:test            → todas
//      npm run db:test -- cash    → solo las que contienen "cash" en el nombre
import { readdirSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

const container = 'supabase_db_restaurant-pos';
const dir = 'supabase/tests';
const filter = process.argv[2] ?? '';
const files = readdirSync(dir).filter(name => name.endsWith('.sql') && name.includes(filter)).sort();

let failed = 0;
for (const name of files) {
  const run = spawnSync('docker', ['exec', '-i', container, 'psql', '-U', 'postgres', '-1', '-q', '-v', 'ON_ERROR_STOP=1'], {
    input: readFileSync(join(dir, name)),
    encoding: 'utf8',
  });
  if (run.error) {
    console.error(`No se pudo ejecutar docker: ${run.error.message}. ¿Está Docker abierto y la base local iniciada (npm run db:start)?`);
    process.exit(1);
  }
  const ok = run.status === 0;
  if (!ok) failed++;
  const error = (run.stderr.match(/ERROR:.*/) ?? [''])[0];
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `  ${error}`}`);
}
console.log(`\n${files.length - failed}/${files.length} pruebas SQL correctas`);
process.exit(failed ? 1 : 0);
