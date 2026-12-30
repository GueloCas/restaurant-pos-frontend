# restaurant-pos: instrucciones para Claude

Lee `docs/plan-rediseno-por-rol.md` antes de empezar cualquier fase del rediseño y trabaja solo en la fase
asignada. Si cambias algo que afecta a otra fase, anótalo en "Notas entre fases" de ese documento.

## Reglas del repositorio

- **No crear archivos `.md` en la raíz.** La documentación va en `docs/`; estas instrucciones, en `.claude/`.
- Textos de la interfaz en español de Chile, tuteando.
- La autorización real está en Supabase (RLS, triggers, RPC). El frontend solo decide qué mostrar; nunca relajes
  reglas de la base para que una pantalla funcione.
- Nada de credenciales en el repo: `.env` está ignorado; usa `.env.example` como plantilla.

## Comandos

- `npm run dev` · `npm run lint` · `npm test` · `npm run build` (incluye `tsc -b`, también de `e2e/`).
- `npm run test:e2e`: pruebas de punta a punta con Playwright (`e2e/`). Necesita la base local iniciada (`npm run db:start`); la primera
  vez en un equipo, `npx playwright install chromium`. Cada archivo reinicia la base local (`supabase db reset`, ~25 s), así que
  tarda unos minutos y **borra los datos locales**. `npm test` no las recoge.
- Antes de terminar una tarea: `npm run lint && npm test && npm run build` en verde.
  Si tocaste SQL: también `npm run db:reset && npm run db:test` (requiere Docker y `npm run db:start`).
  Si tocaste pantallas, rutas, permisos o RPC de un flujo cubierto por `e2e/`: también `npm run test:e2e`.
- El CI de GitHub (`.github/workflows/ci.yml`) corre lo mismo en cada PR y en cada push a `develop` y `main`: un trabajo con
  `npm ci`, lint, `npm test` y build, y otro con Supabase local, `db:test` y `test:e2e`. No usa secretos ni producción.
- Base local: `npm run db:start` · `db:stop` · `db:reset` · `db:status` · `db:test`. `npm run dev` usa la base
  local (`.env.development.local`); `npm run dev:prod`, la de producción (`.env`).

## Convenciones de código

- Por dominio en `src/features/<dominio>/`: `service.ts` (llamadas a Supabase, con `AbortSignal`), `model.ts`
  (funciones puras: validaciones y mensajes de error) y componentes `.tsx`.
- Las funciones puras de `model.ts` y `src/lib/` se prueban en `tests/<nombre>.test.mjs` con `node:test`,
  transpilando el `.ts` con `typescript` (ver cualquier test existente).
- Cargas de datos: `useResource(key, (signal, key) => fetch...(key, signal), { refreshMs? })` de
  `src/lib/useResource.ts`. Las pantallas antiguas usan `useEffect` + `AbortController`; se migran al tocarlas.
- Tiempo real (fase 7B): `useResource(key, load, { refreshMs, live: true })` se actualiza en silencio cuando llega una señal de
  Realtime (`src/lib/live.ts`, alimentada por `RealtimeProvider`, un canal por sesión) y el sondeo queda de respaldo. El evento es solo una
  señal: nunca armes una pantalla con sus datos. Una pantalla nueva que dependa de pedidos o mesas pasa `live: true`; los avisos
  (`features/orders/notices.ts`) salen de comparar dos lecturas del tablero. Una acción que dispare un aviso en otros equipos anota
  antes `markOwnAction(kind, orderId)`, para que su propio equipo no se avise.
- Acciones: candado con `useRef` contra doble clic, `disabled` mientras corre y texto "…ando".
- Errores de la base: traducirlos a mensajes en español en `model.ts`; nunca mostrar el texto crudo.
- Formatos: `money`, `dateTime`, `dayMonthTime`, `time`, `longDate`, `elapsed` de `src/lib/format.ts`
  (CLP sin decimales, hora de America/Santiago). No crear `Intl.*Format` nuevos en componentes.
- UI: primitivas de `src/components/ui` (`Button`, `Card`, `Badge`, `StatTile`, `PageHeader`, `LoadingState`,
  `ErrorState`, `EmptyState`, `Tabs`) y tokens de color de `src/index.css` (`primary`, `danger`, `muted`…).
  Sin colores sueltos. Objetivos táctiles de al menos 44 px (`min-h-11`).
- Accesibilidad: `role="status"` para estados y avisos, `role="alert"` para errores, `Modal` sobre `<dialog>`.
- RPC que devuelven `jsonb`: validar con `jsonObject()` de `src/lib/rpc.ts` antes de convertir al tipo de
  dominio. Argumentos que la función SQL acepta como `null`: `nullableArg()`.

## Pruebas de punta a punta (`e2e/`)

- Se niegan a correr si `E2E_SUPABASE_URL` (por defecto `http://127.0.0.1:54321`) no es `127.0.0.1` o `localhost`
  (`e2e/support/env.ts`, con prueba en `tests/e2e-guard.test.mjs`) y cortan cualquier petición a un Supabase de la nube.
  Nunca las apuntes a producción: reinician la base.
- Cada archivo `*.spec.ts` llama a `freshDatabase()` y parte de la base recién reiniciada con `supabase/seed.sql`; no depende de
  otros archivos. Dentro de un archivo, un flujo largo puede ir en serie (`test.describe.configure({ mode: 'serial' })`).
- El estado previo se arma con RPC (`e2e/support/api.ts`, con las cuentas del seed); la pantalla se usa para lo que se prueba.
- Elementos por rol y nombre accesible (`getByRole`, `getByLabel`) y esperas por condición (`expect(...)`), nunca `waitForTimeout`.
  Los importes se comparan con `pesos()` de `e2e/support/ui.ts`. No cambies una prueba solo para que pase: si falla, revisa si la
  app tiene un error.

## Base de datos (Supabase, proyecto `restaurant-pos`)

- Cada cambio de esquema es una migración nueva en `supabase/migrations/<timestamp>_<nombre>.sql`, con su prueba
  en `supabase/tests/test_<nombre>.sql` y, si aplica, su reversión en `supabase/rollbacks/`.
- Dos entornos: **local** (Docker, `npm run db:start`, lo usa `npm run dev` vía `.env.development.local`) y
  **producción** (proyecto en la nube, `.env`, `npm run build` y `npm run dev:prod`).
- Flujo: migración nueva → `npm run db:reset` (reconstruye local desde `supabase/migrations/` + `seed.sql`) y
  probar en local → aplicar a producción (`npx supabase db push --linked`) **solo con confirmación explícita del
  usuario**. Después: revisar los advisors de seguridad y regenerar `src/lib/database.types.ts` (tipos de
  `public`).
- Pruebas SQL: `npm run db:test` (base local; `npm run db:test -- <filtro>` para una sola).
- `20261208020000_baseline_schema.sql` es el esquema base; `supabase/history/` guarda las migraciones antiguas
  como referencia y no se aplica. No editar migraciones ya aplicadas en producción.
- Funciones nuevas: `set search_path = ''`, nombres calificados (`public.`, `private.`), `revoke` de `public` en
  las internas. Las de lectura respetan RLS (`security invoker`) salvo que se justifique `security definer`.
- `database/` (ignorado por git) es el archivo histórico local de SQL; lo nuevo va siempre en `supabase/`.

## Cuentas y datos de prueba

- En local, `supabase/seed.sql` crea "Restaurante Piloto (local)" con `admin@piloto.test`, `mesero@piloto.test`,
  `cajero@piloto.test` y otro restaurante (`admin@otro.test`); los datos locales se pueden modificar libremente.
- En producción, restaurante de pruebas: "Restaurante Piloto". Nunca crear cuentas, fijar contraseñas ni guardarlas en el repo;
  si falta una cuenta, pedirla al usuario.
- No borrar ni editar registros de auditoría (`operation_events`).
