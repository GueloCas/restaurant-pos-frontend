# restaurant-pos

Punto de venta para restaurantes: salón y mesas, pedidos con envío a cocina y barra, cobro, turnos de caja,
ventas, carta y equipo. Cada restaurante ve solo sus datos y cada rol (administrador, mesero, cajero) solo lo
que le corresponde.

## Stack

React 19 · TypeScript · Vite · Tailwind CSS 4 · React Router 7 · Supabase (Auth, Postgres con RLS, RPC, Edge Functions).

## Empezar

1. Copia `.env.example` a `.env` y completa la URL y la clave *publishable* del proyecto de Supabase.
2. Instala y levanta el entorno de desarrollo:

   ```sh
   npm install
   npm run dev
   ```

## Comandos

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo (http://localhost:5173) |
| `npm run lint` | ESLint |
| `npm test` | Pruebas con `node --test` (`tests/`) |
| `npm run build` | Revisión de tipos y build de producción |

## Estructura

- `src/features/<dominio>/`: `service.ts` (Supabase), `model.ts` (lógica pura, probada) y componentes.
- `src/components/ui/`: primitivas compartidas (botones, tarjetas, estados).
- `src/lib/`: cliente de Supabase, tipos generados, permisos, formatos y hooks.
- `supabase/migrations/`: esquema versionado. `supabase/tests/`: pruebas SQL. `supabase/rollbacks/`: reversiones.
- `supabase/functions/`: Edge Functions.
- `docs/`: documentación, incluido el plan de rediseño por rol (`docs/plan-rediseno-por-rol.md`).
