import { defineConfig, devices } from '@playwright/test';
import { appPort, supabaseKey, supabaseUrl } from './e2e/support/env.ts';

// Falla aquí, antes de abrir nada, si la URL de Supabase no es local.
const url = supabaseUrl();
const key = supabaseKey();

export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.spec.ts',
  // Los archivos reinician la misma base local: no pueden correr en paralelo.
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: `http://127.0.0.1:${appPort}`,
    locale: 'es-CL',
    timezoneId: 'America/Santiago',
    // El service worker dejaría peticiones fuera del alcance de las rutas de prueba; solo `pwa.spec.ts` lo activa.
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    // Se sirve el paquete ya construido: son unas pocas peticiones, no cientos de módulos sueltos. Así un cambio de red
    // de Docker tras reiniciar la base (ERR_NETWORK_CHANGED) casi no tiene dónde caer.
    command: `npx vite build --mode e2e && npx vite preview --mode e2e --host 127.0.0.1 --port ${appPort} --strictPort`,
    url: `http://127.0.0.1:${appPort}/login`,
    reuseExistingServer: false,
    // Las variables del proceso mandan sobre cualquier .env: la app nunca ve las de producción.
    env: { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: key },
    timeout: 120_000,
  },
});
