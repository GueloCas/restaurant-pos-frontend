import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

/** Las pruebas de punta a punta borran y reconstruyen la base: solo corren contra Supabase local. */
const localHosts = new Set(['127.0.0.1', 'localhost']);

export function assertLocalSupabase(value: string | undefined): string {
  let url: URL;
  try { url = new URL(value ?? ''); } catch { throw new Error(`E2E: la URL de Supabase no es válida (${JSON.stringify(value)}). Debe ser http://127.0.0.1:54321.`); }
  if (!localHosts.has(url.hostname)) throw new Error(`E2E: me niego a correr contra ${url.origin}. Estas pruebas reinician la base y solo se ejecutan contra Supabase local (127.0.0.1 o localhost).`);
  return url.origin;
}

export const supabaseUrl = () => assertLocalSupabase(process.env.E2E_SUPABASE_URL ?? 'http://127.0.0.1:54321');

/** La clave publishable de la base local: de E2E_SUPABASE_PUBLISHABLE_KEY o, si falta, de `supabase status`. */
export function supabaseKey(): string {
  if (process.env.E2E_SUPABASE_PUBLISHABLE_KEY) return process.env.E2E_SUPABASE_PUBLISHABLE_KEY;
  const run = spawnSync('npx', ['supabase', 'status', '-o', 'json'], { encoding: 'utf8', shell: true });
  let key: unknown;
  try { key = (JSON.parse(run.stdout) as Record<string, unknown>).PUBLISHABLE_KEY; } catch { /* sin salida válida */ }
  if (typeof key !== 'string' || !key) throw new Error('E2E: no pude leer la clave de la base local. ¿Está levantada? Corre `npm run db:start`.');
  process.env.E2E_SUPABASE_PUBLISHABLE_KEY = key;
  return key;
}

/** La contraseña de las cuentas locales sale de supabase/seed.sql, para no repetirla en otro archivo. */
export function seedPassword(): string {
  const seed = readFileSync(new URL('../../supabase/seed.sql', import.meta.url), 'utf8');
  const match = /crypt\('([^']+)'/.exec(seed);
  if (!match) throw new Error('E2E: no encontré la contraseña de las cuentas de prueba en supabase/seed.sql.');
  return match[1];
}

export const accounts = {
  admin: { email: 'admin@piloto.test', name: 'Ana Admin' },
  mesero: { email: 'mesero@piloto.test', name: 'Mateo Mesero' },
  cajero: { email: 'cajero@piloto.test', name: 'Carla Cajera' },
  otro: { email: 'admin@otro.test', name: 'Óscar Otro' },
} as const;
export type Account = keyof typeof accounts;

export const appPort = 5199;
