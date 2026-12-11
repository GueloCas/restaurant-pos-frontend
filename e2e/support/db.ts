import { spawnSync } from 'node:child_process';
import { asUser } from './api.ts';
import { assertLocalSupabase, supabaseKey, supabaseUrl } from './env.ts';

/** Reconstruye la base local desde supabase/migrations y supabase/seed.sql (`supabase db reset` solo actúa sobre la local). */
export async function resetDatabase() {
  assertLocalSupabase(supabaseUrl());
  const run = spawnSync('npx', ['supabase', 'db', 'reset'], { encoding: 'utf8', shell: true });
  if (run.status !== 0) throw new Error(`E2E: no pude reiniciar la base local. ¿Está Docker abierto y la base iniciada (npm run db:start)?\n${run.stderr || run.stdout}`);
  // Tras el reinicio, Auth y la API tardan unos segundos en responder: se espera a que sirvan una consulta real.
  const deadline = Date.now() + 90_000;
  const pause = () => new Promise(resolve => setTimeout(resolve, 1_000));
  // Primero Auth responde su chequeo de salud (sin tocar la sesión); recién entonces se prueba una consulta.
  while (!(await fetch(`${supabaseUrl()}/auth/v1/health`, { headers: { apikey: supabaseKey() } }).then(response => response.ok, () => false))) {
    if (Date.now() > deadline) throw new Error('E2E: Auth no volvió a responder tras reiniciar la base.');
    await pause();
  }
  // Tres lecturas buenas seguidas: justo después del reinicio la red de Docker aún se reconfigura y cae alguna petición.
  for (let good = 0; good < 3;) {
    try {
      const admin = await asUser('admin');
      const { error } = await admin.from('dining_tables').select('id').limit(1);
      if (error) throw new Error(error.message);
      good++;
    } catch (failure) {
      good = 0;
      if (Date.now() > deadline) throw failure;
    }
    await pause();
  }
}
