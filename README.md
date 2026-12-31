# restaurant-pos

Punto de venta para restaurantes: salón y mesas, pedidos con envío a cocina y barra, cobro, turnos de caja,
ventas, carta y equipo. Cada restaurante ve solo sus datos y cada rol (administrador, mesero, cajero) solo lo
que le corresponde.

## Stack

React 19 · TypeScript · Vite · Tailwind CSS 4 · React Router 7 · Supabase (Auth, Postgres con RLS, RPC, Edge Functions).

## Empezar

Hay dos entornos de Supabase: **local** (Docker, para desarrollar) y **producción** (el proyecto en la nube).

1. Instala dependencias: `npm install`.
2. Abre Docker Desktop y levanta la base local: `npm run db:start` (la primera vez descarga las imágenes).
   Se crea desde `supabase/migrations/` y carga `supabase/seed.sql` con un restaurante y cuentas de prueba.
3. Crea `.env.development.local` con la URL y la clave *Publishable* que muestra `npm run db:status`
   (ver `.env.example`).
4. `npm run dev` y entra con `admin@piloto.test`, `mesero@piloto.test` o `cajero@piloto.test` (la contraseña
   local está en `supabase/seed.sql`).

Para producción, copia `.env.example` a `.env` con los valores del proyecto en la nube. Lo usan
`npm run build` y `npm run dev:prod`.

## Comandos

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo contra la base local (http://localhost:5173) |
| `npm run dev:prod` | Servidor de desarrollo contra producción |
| `npm run lint` | ESLint |
| `npm test` | Pruebas con `node --test` (`tests/`) |
| `npm run test:e2e` | Pruebas de punta a punta con Playwright (`e2e/`) contra la base local; reinician la base |
| `npm run build` | Revisión de tipos y build de producción |
| `npm run db:start` / `db:stop` | Levanta o detiene Supabase local |
| `npm run db:reset` | Reconstruye la base local desde las migraciones y el seed |
| `npm run db:status` | URL, claves y puertos de la base local (Studio en http://127.0.0.1:54323) |
| `npm run db:test` | Pruebas SQL de `supabase/tests/` contra la base local |

## Pruebas de punta a punta

Playwright recorre los flujos críticos en un navegador real contra la base local: tomar un pedido, cobrar, cerrar el turno,
accesos por rol y devoluciones.

1. La primera vez en un equipo: `npx playwright install chromium`.
2. Con Docker abierto y la base iniciada (`npm run db:start`): `npm run test:e2e`. Levanta la app en el puerto 5199 y no usa tu
   servidor de desarrollo.

Cada archivo de `e2e/` reinicia la base local desde las migraciones y `supabase/seed.sql` (unos 25 segundos), así que **borra los
datos locales** y la suite tarda unos tres minutos. Se niegan a correr si la URL de Supabase no es `127.0.0.1` o `localhost`.
Si una prueba falla, el reporte queda en `playwright-report/` (`npx playwright show-report`).

## App instalable (PWA)

La app se puede instalar en el celular, la tablet o el computador desde el navegador, siempre que se sirva por **HTTPS** (o desde
`localhost`). Por la IP de la red local, sin HTTPS, no hay service worker (en iPhone igual se puede agregar a la pantalla de inicio). El hosting debe devolver `index.html` en todas las rutas. Para probarla en
tu equipo: `npm run build` y `npm run preview` (con `npm run dev` no hay service worker).

El service worker (`vite.config.ts`) guarda solo la app y las fuentes, nunca datos de Supabase: sin conexión abre, pero no permite
tomar pedidos ni cobrar. Cuando hay una versión nueva se avisa y la persona decide cuándo actualizar.

## Integración continua

`.github/workflows/ci.yml` corre en cada pull request y en cada push a `develop` y `main`: un trabajo con `npm ci`, lint,
`npm test` y build, y otro que levanta Supabase local y corre `db:test` y `test:e2e`. No usa secretos ni toca producción; si
una prueba de punta a punta falla, guarda el reporte de Playwright como artefacto.

## Estructura

- `src/features/<dominio>/`: `service.ts` (Supabase), `model.ts` (lógica pura, probada) y componentes.
- `src/components/ui/`: primitivas compartidas (botones, tarjetas, estados).
- `src/lib/`: cliente de Supabase, tipos generados, permisos, formatos y hooks.
- `supabase/migrations/`: esquema versionado (base + cambios). `supabase/seed.sql`: datos locales.
  `supabase/tests/`: pruebas SQL. `supabase/rollbacks/`: reversiones. `supabase/history/`: migraciones antiguas, solo
  referencia.
- `supabase/functions/`: Edge Functions.
- `e2e/`: pruebas de punta a punta (Playwright). `.github/workflows/`: CI.
- `docs/`: documentación, incluido el plan de rediseño por rol (`docs/plan-rediseno-por-rol.md`).
