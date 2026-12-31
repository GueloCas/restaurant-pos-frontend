# Plan: rediseño por rol (Admin · Mesero · Cajero)

> Documento de contexto compartido. Cada sesión de desarrollo debe leerlo completo antes de empezar
> y trabajar **solo** en la fase que se le asignó. Si una decisión cambia, se actualiza aquí.
>
> Última actualización: 2026-12-11 · Estado: **fases 0 a 7B hechas**; faltan por aplicar en producción las migraciones de
> la fase 4 y de la 7B (ver §9, "Estado" y las notas de la fase 7B)
>
> **Regla del repo:** no se crean archivos `.md` en la raíz. La documentación va en `docs/` (versionada) y las
> instrucciones para Claude en `.claude/CLAUDE.md`.

---

## 1. Objetivo

Hoy la app es una sola interfaz para los tres roles: el mismo layout, la misma barra de navegación y el mismo
dashboard estático; solo se esconden pestañas según permisos. El objetivo es dividirla en **tres espacios de
trabajo**, cada uno diseñado para la tarea y el dispositivo de su rol:

| Espacio | Para | Dispositivo | Navegación | Inicio |
|---|---|---|---|---|
| **Administración** (`/admin`) | Admin | Escritorio | Menú lateral | Resumen del día |
| **Salón** (`/salon`) | Mesero (y admin, ver §3) | Celular, vertical | Barra inferior | Mis mesas |
| **Caja** (`/caja`) | Cajero (y admin, ver §3) | Tablet o PC en el mesón | Menú lateral compacto | Cola de cobros |

**Requisito clave:** el admin puede trabajar también como mesero y como cajero. Lo hace cambiando de espacio
de trabajo, sin cerrar sesión (§3).

**Lo que no cambia:** la autorización real vive en Supabase (RLS, triggers y RPC). El frontend solo decide qué
se muestra. Ninguna fase debe relajar reglas de la base para que una pantalla funcione.

---

## 2. Lo que ya tenemos

### Stack

| Pieza | Versión / detalle |
|---|---|
| Lenguaje | TypeScript ~6.0 (`strict` vía `tsconfig.app.json`, `verbatimModuleSyntax`, `erasableSyntaxOnly`) |
| UI | React 19.2, React DOM 19.2 |
| Router | react-router-dom 7.18 (modo declarativo: `<Routes>`/`<Route>`, `lazy()` por página) |
| Estilos | Tailwind CSS 4.3 (`@tailwindcss/vite`), tokens en `src/index.css` (`@theme`) |
| Tipografía | Inter (Google Fonts en `index.html`) |
| Build / dev | Vite 8.3, `@vitejs/plugin-react` |
| Backend | Supabase (proyecto `restaurant-pos`, región sa-east-1, Postgres 17): Auth, RLS, RPC en `public`, funciones internas en `private`, Edge Function `invite-employee` |
| Cliente | `@supabase/supabase-js` 2.109 (`src/lib/supabase.ts`, variables `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` en `.env`) |
| Lint | ESLint 10 + typescript-eslint + react-hooks + react-refresh |
| Pruebas | `node --test` sobre funciones puras (`tests/*.test.mjs` transpilan `model.ts` con `typescript`) |

### Estructura de carpetas actual

```
src/
  App.tsx, main.tsx, index.css (tokens), App.css (restos de la plantilla)
  components/      Brand, Modal, ProtectedRoute
  context/         AuthProvider, auth-context (user, profile, session)
  layouts/         POSLayout (único layout para todos)
  lib/             permissions.ts (roles y permisos de UI), supabase.ts, services/auth.ts
  pages/           Home, Login, AcceptInvitation, Dashboard
  routes/          PageRouter.tsx
  features/<dominio>/
    service.ts     llamadas a Supabase (select / rpc), con AbortSignal
    model.ts       funciones puras: validaciones, mensajes de error → probadas en tests/
    *.tsx          pantallas y componentes del dominio
    dominios: catalog, modifiers, orders, payments, printing, sales, shifts, staff, tables
supabase/functions/invite-employee/   Edge Function (versionada)
tests/                                 node:test, una por dominio
database/  (IGNORADO por git)          migraciones y pruebas SQL aplicadas a mano
docs/                                  documentación del proyecto (este plan, propuestas, validación de la base)
```

### Convenciones que se mantienen

- Cada dominio tiene `service.ts`, `model.ts` y sus componentes. La lógica pura va en `model.ts` y se prueba.
- Las cargas usan `useEffect` + `AbortController`, ignoran respuestas después de abortar y muestran estados
  de carga, error con "Reintentar" y vacío.
- Las acciones usan un `useRef` como candado contra doble clic, más `disabled` y texto "…ando".
- Los errores de la base se traducen a mensajes en español y nunca se muestra el texto crudo.
- Formato CLP con `Intl.NumberFormat('es-CL', { currency: 'CLP', maximumFractionDigits: 0 })` y fechas en
  `America/Santiago`.
- Accesibilidad: `role="status"` / `role="alert"`, objetivos táctiles de al menos 44 px (`min-h-11`), `Modal`
  sobre `<dialog>`.
- Los textos de la interfaz van en español de Chile y tutean.

### Backend existente que se reutiliza

- **Tablas:** `tenants`, `profiles` (`is_active`), `dining_tables`, `categories` (`print_destination`),
  `products`, `modifier_groups`, `modifiers`, `product_modifier_groups`, `orders`, `order_items`,
  `order_item_modifiers`, `payments`, `payment_refunds`, `cash_shifts`, `cash_movements`, `print_jobs`,
  `operation_events` (auditoría).
- **RPC:** `open_table_order`, `add_order_item`, `send_order_items`, `request_order_bill`, `settle_order`,
  `refund_payment`, `open_cash_shift`, `close_cash_shift`, `cash_shift_state`, `record_cash_movement`,
  `sales_history`, `sale_order_detail`, `order_print_data`, `save_dining_table`, `reconcile_dining_table`,
  `set_product_modifier_groups`, `set_staff_active`, `update_staff_profile`.
- **Reglas que ya aplica la base:**
  - `guard_changes`: totales calculados en el servidor; anular un pedido exige admin o cajero, un motivo y
    que no tenga pagos.
  - `sync_table_status`: el estado de la mesa sigue al pedido.
  - `guard_item_dispatch`: los ítems se envían solo con `send_order_items`.
- **RLS relevante para este plan:**
  - `profiles`: mesero y cajero **solo leen su propio perfil**. No pueden ver nombres de compañeros.
  - `operation_events`, `cash_shifts`: solo admin y cajero.
  - `orders`: el mesero lee solo los pedidos `OPEN`.
  - `tenants`: todos leen su restaurante y solo el admin lo edita.

### Permisos de UI actuales (`src/lib/permissions.ts`)

| Permiso | Admin | Mesero | Cajero |
|---|:-:|:-:|:-:|
| viewTables, createOrders, editOwnOrders, requestBill, viewCatalog | ✓ | ✓ | ✓ |
| editOtherOrders, collectPayments, cancelOrders, cancelSentItems, viewSalesHistory, changeAvailability | ✓ | | ✓ |
| manageCatalog, manageTables, refundPayments, manageStaff, manageRestaurant | ✓ | | |

---

## 3. Espacios de trabajo y modo del admin

### Acceso por rol

| Rol | Espacios permitidos | Espacio por defecto |
|---|---|---|
| ADMIN | admin, salon, caja | admin |
| CASHIER | caja, salon *(decisión D1)* | caja |
| WAITER | salon | salon |

### Comportamiento

- Al iniciar sesión se entra al último espacio usado. Se guarda en `localStorage` con la clave
  `pos:workspace:<userId>` y, si ya no está permitido para el rol, se usa el espacio por defecto.
- El selector de espacio aparece en la cabecera (o en el menú de cuenta) **solo si el rol tiene más de un
  espacio**. Muestra el espacio activo con su nombre y color de acento.
- Cuando el admin trabaja en Salón o Caja ve exactamente lo mismo que el mesero o el cajero, más las acciones
  extra que su rol permite:
  - En Salón: puede editar pedidos ajenos y anular.
  - En Caja: puede hacer devoluciones.
  Una etiqueta discreta, "Modo mesero" o "Modo caja", le recuerda dónde está.
- Los pedidos que abre el admin desde Salón quedan con `waiter_id = admin`, así que "Mis mesas" funciona igual.
- Las rutas de un espacio no permitido redirigen al inicio del espacio por defecto. No se muestra un "sin
  acceso" en blanco.

### Mapa de rutas

```
/                         landing (Home)
/login, /aceptar-invitacion
/inicio                   redirección según rol y último espacio (reemplaza /dashboard)

/admin                    Resumen del día
/admin/salon              Gestión de mesas (crear/editar/zonas, estado en vivo)
/admin/carta              Productos  · pestañas: Productos | Categorías | Opciones y extras
/admin/equipo             Empleados
/admin/ventas             Ventas e informes · pestañas: Cobros | Cierres de caja | Anulaciones | Devoluciones
/admin/configuracion      Datos del restaurante, destinos de impresión

/salon                    Mis mesas
/salon/mesas              Salón (cuadrícula de mesas)
/salon/mesas/:tableId     Pedido de la mesa
/salon/carta              Carta (solo consulta + disponibilidad)

/caja                     Cola de cobros (+ barra de turno)
/caja/cobro/:orderId      Cobro de un pedido
/caja/turno               Turno: apertura, movimientos, cierre, cierres anteriores
/caja/ventas              Ventas del turno abierto
/caja/disponibilidad      Marcar productos agotados

Redirecciones de rutas antiguas (mantener al menos una versión):
/dashboard → /inicio · /mesas → /salon/mesas · /mesas/:id → /salon/mesas/:id
/ventas → /admin/ventas o /caja/ventas · /catalogo → /admin/carta o /salon/carta
/catalogo/opciones → /admin/carta?tab=opciones · /empleados → /admin/equipo
```

> Nota: `/caja` hoy existe y mezcla turno y cuentas. En la fase 4 pasa a ser la cola de cobros.

---

## 4. Lo que falta (brechas detectadas)

### Infraestructura y proceso
1. **Las migraciones no están versionadas.** `database/` está en `.gitignore` y los SQL se aplican a mano.
   Una sesión en otro worktree no puede ver ni reproducir el esquema. → Se resuelve en la fase 0.
2. **No hay tipos generados de la base.** Las respuestas de `select` y `rpc` se tipan a mano o quedan como
   `any`. → `supabase gen types` en `src/lib/database.types.ts`.
3. **No hay `.claude/CLAUDE.md`** ni un README propio (el README es el de la plantilla de Vite). Las sesiones arrancan
   sin contexto.
4. **No hay CI.** Lint, tests y build se corren a mano. *(Opcional: GitHub Actions con
   `npm ci && npm run lint && npm test && npm run build`.)*
5. **Sobran restos de la plantilla:** `src/App.css`, `src/assets/react.svg`, `src/assets/vite.svg`.

### Frontend
6. **No hay componentes base.** Las clases de botón, tarjeta y badge se repiten como strings en cada archivo
   (por ejemplo `const button = 'min-h-11 rounded-xl ...'`). → `src/components/ui/`.
7. **El formato de moneda y fecha está duplicado.** Hay 11 `Intl.NumberFormat` repartidos. → `src/lib/format.ts`.
8. **El patrón de carga se repite en cada página** (useEffect + abort + reload). → Un hook `useResource`
   con refresco opcional cada N segundos.
9. **No hay datos en vivo.** Todo depende de botones "Actualizar". → Primero sondeo periódico en los tableros
   (fase 2) y después Supabase Realtime (fase 7).
10. **No hay iconos.** *(Decisión D3.)*
11. **No hay layout móvil.** La navegación superior está pensada para escritorio.
12. **`TableDetailPage` concentra todo:** pedido, carta, comandas, impresión, cobro y anulación.
    → Se divide entre la fase 3 (pedido) y la fase 4 (cobro).
13. **El permiso `manageRestaurant` no tiene pantalla.**

### Datos (backend)
14. **No se pueden mostrar nombres de empleados a mesero ni cajero.** → RPC `staff_directory()`.
15. **No hay una vista consolidada de pedidos abiertos** con mesa, mesero, tiempo, conteo de ítems por estado
    y si se pidió la cuenta. → RPC `open_orders_board()`.
16. **No hay resumen del día ni alertas** para el admin. → RPC `admin_day_summary(p_day)`.
17. **No hay un feed de actividad legible.** `operation_events` guarda JSON crudo; falta traducirlo a texto y
    resolver nombres de actores.
18. **No hay configuración del restaurante** más allá de `tenants.name`. Por ejemplo, el umbral de "pedido
    olvidado" está fijo. *(Opcional: `tenants.settings jsonb`.)*

### Pruebas
19. **Solo se prueban funciones puras.** No hay pruebas de componentes ni end-to-end. *(Decisión D4.)*
20. **Las pruebas SQL** (`database/test_*.sql`) existen pero no están versionadas ni se corren de forma
    automática.

---

## 5. Estructura de carpetas objetivo

Se agrega una capa de **espacios de trabajo** encima de `features/`. Los dominios no se mueven: siguen siendo
dueños de su lógica, y los espacios solo componen pantallas.

```
src/
  app/                       (opcional: mover App.tsx y PageRouter aquí en la fase 1)
  components/
    ui/                      Button, IconButton, Card, Badge, StatTile, PageHeader,
                             EmptyState, ErrorState, LoadingState, Tabs, SegmentedControl
    Modal.tsx, Brand.tsx, ProtectedRoute.tsx
  lib/
    workspaces.ts            tipos y reglas de espacios (puras y probadas)
    format.ts                money(), dateTime(), elapsed()
    useResource.ts           carga con abort + reload + intervalo opcional
    database.types.ts        generado por supabase gen types
    permissions.ts, supabase.ts, services/auth.ts
  workspaces/
    admin/   AdminLayout.tsx  pages/ (Summary, Floor, Menu, Team, Reports, Settings)
    salon/   SalonLayout.tsx  pages/ (MyTables, Floor, OrderScreen, Menu)
    caja/    CajaLayout.tsx   pages/ (Queue, Checkout, Shift, ShiftSales, Availability)
    WorkspaceSwitcher.tsx
  features/<dominio>/         (igual que hoy; aquí viven service, model y componentes reutilizables)
  pages/                      Home, Login, AcceptInvitation
supabase/
  migrations/                 SQL versionado (fase 0)
  tests/                      pruebas SQL versionadas (fase 0)
  functions/invite-employee/
tests/                        node:test (se agregan workspaces, format, board, summary)
```

**Regla de propiedad de archivos.** Sirve para que las fases 3, 4 y 5 puedan ir en paralelo:

| Fase | Es dueña de |
|---|---|
| 3 · Salón | `src/workspaces/salon/**`, `src/features/orders/**`, `src/features/tables/**` (excepto lo que usa admin) |
| 4 · Caja | `src/workspaces/caja/**`, `src/features/payments/**`, `src/features/shifts/**` |
| 5 · Admin | `src/workspaces/admin/**`, `src/features/{sales,staff,catalog,modifiers}/**`, `src/features/dashboard/**` (nuevo) |
| Compartido | `components/ui`, `lib/*`, router y layouts base: **solo las fases 0, 1 y 2** los crean. Las fases 3 a 5 pueden **agregar** variantes, pero no deben cambiar las API existentes sin coordinarlo. |

---

## 6. Fases

Orden y dependencias:

```
Fase 0 (base técnica) ─▶ Fase 1 (espacios y rutas) ─▶ Fase 2 (datos para tableros)
                                                         │
                                ┌────────────────────────┼────────────────────────┐
                                ▼                        ▼                        ▼
                         Fase 3 Salón             Fase 4 Caja              Fase 5 Admin
                                └────────────────────────┼────────────────────────┘
                                                         ▼
                                            Fase 6 Diseño visual ─▶ Fase 7 Tiempo real y pulido
```

Cada fase termina con `npm run lint`, `npm test` y `npm run build` en verde, y con la prueba manual descrita
en "Cómo verificar". Las migraciones se aplican al proyecto de Supabase **solo con la confirmación del
usuario**.

---

### Fase 0 · Base técnica

**Objetivo:** que cualquier sesión pueda trabajar con contexto completo y piezas compartidas, sin cambiar
nada visible para el usuario.

**Alcance**
1. **Integrar lo pendiente en `main` local:** la rama `feature/dispatch-guard-and-staff-deactivation` (con
   desactivación de empleados, "Anular pedido" y este plan, todo ya en commits) se fusiona en `main`. Por ahora
   no hay repositorio remoto: el anterior (`GueloCas/restaurant-pos-frontend`) se borró y `origin` todavía
   apunta a él.
2. **Versionar el esquema:**
   - Crear `supabase/migrations/` con un esquema base generado desde el proyecto actual (el esquema, sin
     datos), por ejemplo con `supabase db dump --schema public,private` o con un export equivalente.
   - Mover las pruebas SQL a `supabase/tests/`.
   - Quitar `database/` del `.gitignore`, o dejarlo como archivo histórico y documentar que lo nuevo va a
     `supabase/migrations`.
3. **Tipos:** generar `src/lib/database.types.ts` y tipar `createClient<Database>()`. No hace falta tipar
   todos los servicios en esta fase; basta con dejar listo el cliente.
4. **`.claude/CLAUDE.md`** (no en la raíz): comandos, convenciones (§2), la regla de no crear `.md` en la raíz,
   un enlace a `docs/plan-rediseno-por-rol.md` y la regla de propiedad de
   archivos.
5. **`src/lib/format.ts`** (`money`, `dateTime`, `time`, `elapsed`) con pruebas. Se reemplazan los
   `Intl.NumberFormat` duplicados solo donde sea mecánico.
6. **`src/lib/useResource.ts`:** `{ data, error, loading, reload }`, con `AbortController` y la opción
   `refreshMs`. Se prueba en una pantalla existente (sugerida: `CashierPage`) para validar el patrón.
7. **`src/components/ui/`:** primitivas mínimas que repliquen el estilo **actual** (el rediseño visual es la
   fase 6): `Button` (primary, secondary, danger, ghost), `Card`, `Badge`, `StatTile`, `PageHeader`,
   `EmptyState`, `ErrorState`, `LoadingState`, `Tabs`.
8. Borrar los restos de la plantilla y reemplazar el contenido del `README.md` existente por uno breve del
   proyecto (no se agregan otros `.md` en la raíz).
9. **Sacar `.env` de git:** está versionado desde el commit inicial `94b97a0`. Solo tiene la URL y la clave
   publishable de Supabase, que son públicas por diseño, pero igual se debe:
   - agregar `.env` y `.env.*` (excepto `.env.example`) al `.gitignore`;
   - hacer `git rm --cached .env` conservando el archivo local;
   - crear `.env.example` sin valores reales;
   - decidir con el usuario si se limpia el historial antes de subirlo al repo nuevo, o si se rota la clave
     publishable.
10. **Supabase local para desarrollo** (el proyecto en la nube queda como producción):
   - `supabase/config.jsonc` (de `npx supabase init`), `supabase/seed.sql` con datos de prueba y la CLI
     `supabase` como dependencia de desarrollo. Requiere Docker Desktop abierto.
   - `npm run db:start` levanta la base local (API 54321, Postgres 54322, Studio 54323, correos de prueba en
     Mailpit 54324); `npm run db:reset` la reconstruye desde `supabase/migrations/` y carga `seed.sql`;
     `npm run db:status` muestra la URL y la clave; `npm run db:test` corre las pruebas de `supabase/tests/`
     (cada una en una transacción que se deshace); `npm run db:stop` la detiene.
   - Variables: `.env.development.local` (local, lo usa `npm run dev`) y `.env` (producción, lo usan
     `npm run build` y `npm run dev:prod`). Ambos ignorados; la plantilla es `.env.example`.
   - Flujo de un cambio de esquema: migración nueva → `npm run db:reset` y probar en local → con la
     confirmación del usuario, `npx supabase db push --linked` a producción → advisors → regenerar tipos.
   - Antes del primer `db push`: reparar el historial de producción (requiere confirmación del usuario), porque
     las 19 migraciones antiguas se consolidaron en `20261208020000_baseline_schema.sql`:
     `npx supabase migration repair --linked --status reverted <las 19 versiones de supabase/history/>` y
     `npx supabase migration repair --linked --status applied 20261208020000`.
11. **Repositorio nuevo en GitHub** (último paso de la fase, cuando todo lo anterior esté listo):
   - Revisar que no se suba nada sensible: `.env` sigue ignorado y no hay credenciales en `supabase/` ni en
     las migraciones.
   - El usuario crea el repositorio (privado) e inicia sesión en `gh` (`gh auth login`). Esto no lo hace la
     sesión.
   - Cambiar `origin` al repo nuevo, subir `main` con su historial y proteger `main`.
   - Agregar CI (GitHub Actions: `npm ci`, `npm run lint`, `npm test`, `npm run build`).
   - Desde aquí cada fase trabaja con su rama y su PR hacia `main`.
12. Desplegar de nuevo la Edge Function `invite-employee` si la versión publicada no tiene el chequeo de
    `is_active` (requiere la confirmación del usuario).

**Fuera de alcance:** cambiar rutas o layouts, o rediseñar pantallas.

**Criterios de aceptación**
- Clonando el repo nuevo, `.env` + `npm i` + `npm run dev` funcionan, y el esquema se puede reconstruir desde
  `supabase/migrations`.
- El CI pasa en GitHub sobre `main`.
- La app se ve y se comporta igual que antes.
- Lint, tests y build en verde, con tests nuevos para `format.ts`.

---

### Fase 1 · Espacios de trabajo, rutas y layouts

**Objetivo:** que cada rol entre a su espacio, con su navegación, y que el admin pueda cambiar de espacio.
Las páginas internas siguen siendo las actuales.

**Alcance**
1. **`src/lib/workspaces.ts`** (funciones puras, probadas):
   - `type Workspace = 'admin' | 'salon' | 'caja'`
   - `workspacesFor(role)`, `defaultWorkspace(role)`, `canUseWorkspace(role, ws)`
   - `resolveHome(role, stored)` → ruta inicial
   - `navFor(workspace, role)` → ítems de navegación (etiqueta, ruta, permiso)
2. **Layouts:**
   - `AdminLayout`: menú lateral fijo en escritorio y cajón deslizable en móvil.
   - `SalonLayout`: cabecera mínima y barra inferior con 3 pestañas (Mis mesas, Salón, Carta).
     Pensado para 360–430 px de ancho.
   - `CajaLayout`: menú lateral compacto con espacio reservado para la barra de turno (la llena la fase 4).
   - Los tres comparten el menú de cuenta (nombre, rol, cerrar sesión) y el `WorkspaceSwitcher`.
3. **Rutas** según §3. Las páginas actuales se montan dentro de los nuevos layouts como relleno temporal:
   - `/salon/mesas` → `TablesPage`, `/salon/mesas/:id` → `TableDetailPage`
   - `/caja` → `CashierPage`
   - `/admin/ventas` → `SalesPage`
   - `/admin/equipo` → `StaffPage`
   - `/admin/carta` → `CatalogPage`
   - `/admin/salon` → `TablesPage`
4. `/inicio` resuelve el espacio. Se agregan las redirecciones de las rutas antiguas.
5. `ProtectedRoute` recibe `workspace`. Si el rol no tiene acceso, redirige al inicio de su espacio por
   defecto.
6. Se elimina `pages/Dashboard.tsx` y `layouts/POSLayout.tsx` cuando ya no se usen.
7. Inicios provisionales: "Mis mesas" y "Resumen" pueden ser una página simple con accesos directos hasta las
   fases 3 y 5.

**Criterios de aceptación**
- El mesero entra a `/salon` y no ve ni puede abrir `/admin` ni `/caja`.
- El cajero entra a `/caja` (y a `/salon` según D1).
- El admin entra a `/admin`, cambia a Salón y a Caja con el selector y, al volver a iniciar sesión, cae en el
  último espacio usado.
- Las rutas antiguas redirigen bien.
- Tests de `workspaces.ts` cubren todas las combinaciones de rol y espacio.

**Cómo verificar:** iniciar sesión con las tres cuentas de prueba (admin, mesero y cajero, ver §8) en
escritorio y en un viewport móvil de 375 px.

---

### Fase 2 · Datos para tableros (backend + servicios)

**Objetivo:** tener las consultas que alimentan los inicios de los tres espacios, con RLS correcta y
pruebas SQL.

**Alcance (migraciones en `supabase/migrations/`, cada una con su prueba en `supabase/tests/`)**

1. **`public.staff_directory()`** `SECURITY DEFINER`, `search_path = ''`
   - Devuelve `id, full_name, role, is_active` del restaurante del actor.
   - La pueden usar todos los roles autenticados.
   - **No** expone correo ni otros datos personales.
2. **`public.open_orders_board()`** `SECURITY INVOKER` (respeta la RLS de `orders`)
   - Una fila por pedido `OPEN`: `order_id, table_id, table_number, zone, table_status, waiter_id,
     waiter_name, created_at, subtotal, total_amount, items_pending, items_sent, items_served,
     bill_requested (table_status = 'BILL_REQUESTED')`.
   - Orden: primero `bill_requested`, después `created_at`.
   - Para `waiter_name` hace join con `profiles` dentro de una función definer auxiliar, o reutiliza
     `staff_directory`.
3. **`public.admin_day_summary(p_day date default current_date at Santiago)`** solo ADMIN. Devuelve un
   objeto JSON:
   - `sales`: total cobrado vigente, número de cobros, ticket promedio, propinas y devoluciones. Debe ser
     **consistente con `sales_history`**; conviene reutilizar su lógica.
   - `floor`: mesas totales, ocupadas, con cuenta solicitada y pedidos abiertos.
   - `shift`: turno abierto (quién lo abrió, desde cuándo, efectivo esperado) o `null`.
   - `by_hour`: ventas por hora del día.
   - `top_products`: los 5 más vendidos (cantidad y monto).
   - `alerts[]`, con `type`, `severity`, `message_key`, `entity_id`:
     - `STALE_ORDER`: pedido abierto hace más de N horas (por defecto 4; configurable si se implementa D5).
     - `EMPTY_ORDER`: pedido abierto sin ítems hace más de 30 minutos (el caso de la mesa B1).
     - `TABLE_MISMATCH`: el estado de la mesa no coincide con sus pedidos.
     - `UNAVAILABLE_PRODUCTS`: productos marcados no disponibles (cuántos).
     - `SHIFT_DIFFERENCE`: el último cierre tuvo diferencia distinta de 0.
     - `CANCELLATIONS_TODAY`: pedidos anulados hoy (cuántos).
4. **`public.recent_activity(p_limit int default 30)`** para ADMIN y CASHIER. Lee `operation_events` y
   devuelve `created_at, actor_name, entity, operation, entity_id, summary` con datos mínimos. El texto final
   lo arma el frontend.

**Frontend**
- `src/features/dashboard/service.ts` y `model.ts`: tipos de los RPC anteriores, mapeo de `alerts` a textos en
  español y `activityText(event)`. Todo con pruebas en `tests/dashboard.test.mjs`.
- `fetchOpenOrdersBoard()` en `features/orders/service.ts` y `fetchStaffDirectory()` en `features/staff/service.ts`.

**Criterios de aceptación**
- Pruebas SQL:
  - El mesero ve los pedidos abiertos de todos, pero no puede leer `admin_day_summary`.
  - El cajero no puede leer `admin_day_summary`.
  - Ningún RPC deja ver datos de otro restaurante.
  - `staff_directory` no devuelve correos.
- `admin_day_summary.sales` coincide con `sales_history` para el mismo día, en una prueba con datos sembrados.
- Revisar los advisors de seguridad de Supabase después de aplicar las migraciones.

---

### Fase 3 · Espacio Salón (mesero)

**Objetivo:** que tomar un pedido desde el celular sea rápido y que el mesero nunca pierda de vista sus mesas.

**Pantallas**

1. **Mis mesas** (`/salon`)
   - Usa `open_orders_board()` filtrado por `waiter_id = yo` y se refresca cada 20 s.
   - Cada tarjeta muestra: mesa y zona, tiempo abierto ("hace 25 min"), total, una insignia "N por enviar"
     cuando hay pendientes, y "Cuenta solicitada" si corresponde.
   - Arriba, un aviso si alguna mesa tiene productos sin enviar hace más de 5 minutos.
   - Botón principal "Abrir mesa", que lleva a Salón filtrado por mesas disponibles.
   - Estado vacío: "No tienes mesas abiertas" con el botón "Abrir mesa".
   - Si el usuario es admin o cajero en este espacio, aparece el filtro "Mías / Todas".
2. **Salón** (`/salon/mesas`)
   - Cuadrícula de mesas por zona, con chips de zona deslizables en horizontal.
   - Cada mesa muestra su estado y, si está ocupada, el mesero y el total, tomados de
     `open_orders_board`. Las mesas propias aparecen destacadas.
   - Tocar una mesa disponible abre un diálogo para confirmar "Abrir pedido en mesa X"; al confirmar se
     llama a `open_table_order` y se navega al pedido.
   - Tocar una mesa ocupada abre su pedido: editable si es propia o si el rol permite `editOtherOrders`; si
     no, en modo consulta.
3. **Pedido** (`/salon/mesas/:tableId`) reemplaza a `TableDetailPage` en este espacio.
   - Cabecera fija: mesa, mesero, tiempo y total.
   - **Carta:** buscador, categorías como chips y productos en lista táctil. Al tocar un producto con
     opciones se abre una hoja inferior con modificadores, cantidad y nota (reutiliza la lógica de
     `OrderEditor`).
   - **Bandeja de pendientes:** hoja inferior plegable con "N por enviar · $X" y el botón principal "Enviar a
     cocina/barra" (`send_order_items`).
   - **Enviados:** lista agrupada por estado (enviado → servido), con la acción "Marcar servido".
   - **Acciones del pedido:** "Solicitar cuenta" e "Imprimir pedido". "Anular pedido" solo aparece si el rol
     tiene `cancelOrders` y en un menú secundario, no a la vista.
   - **No incluye cobro.** Para admin y cajero aparece el enlace "Ir a cobrar", que lleva a
     `/caja/cobro/:orderId`.
4. **Carta** (`/salon/carta`): solo consulta, con búsqueda, categorías y la etiqueta "Agotado" en los
   productos no disponibles.

**Refactor:** dividir `OrderEditor` en componentes reutilizables: `MenuPicker`, `ModifierSheet`,
`PendingTray`, `SentItemsList`. Viven en `features/orders/components/`.

**Criterios de aceptación**
- En un viewport de 375 px, el flujo completo (abrir mesa → agregar 3 productos, uno con opciones → enviar →
  marcar servido → solicitar cuenta) se hace sin scroll horizontal y con objetivos táctiles de al menos 44 px.
- Un mesero no puede editar el pedido de otro: la interfaz lo muestra en consulta y la base lo rechaza
  igual.
- El admin en modo Salón puede hacer todo lo anterior y además editar pedidos ajenos.
- `TableDetailPage` deja de usarse en Salón.

---

### Fase 4 · Espacio Caja (cajero)

**Objetivo:** cobrar rápido, sin errores, con el turno siempre visible.

**Pantallas**

1. **Barra de turno** (en `CajaLayout`, siempre visible)
   - Con turno abierto muestra: "Turno abierto desde 18:05 · por Ana · Efectivo esperado $X" y los botones
     "Movimiento" y "Cerrar turno".
   - Sin turno abierto, el contenido de Caja queda bloqueado con un panel que pide el fondo inicial para
     abrirlo (`open_cash_shift`). Las pantallas de consulta (ventas, disponibilidad) siguen accesibles.
2. **Cola de cobros** (`/caja`)
   - Usa `open_orders_board()` y se refresca cada 15 s.
   - Sección 1 "Cuenta solicitada", ordenada por tiempo de espera, con el tiempo destacado.
   - Sección 2 "En servicio": mesa, mesero, total y tiempo.
   - Cada tarjeta lleva el botón "Cobrar", que abre `/caja/cobro/:orderId`.
   - Las tarjetas de pedidos vacíos o con pendientes sin enviar llevan una marca visible ("Sin productos",
     "Pendientes sin enviar"), porque así no se pueden cobrar.
3. **Cobro** (`/caja/cobro/:orderId`) reemplaza a `CheckoutPanel` dentro de la mesa.
   - A la izquierda, el detalle del pedido en solo lectura: ítems, opciones y subtotal.
   - A la derecha: propina (sin propina, 10 % o monto libre), medio de pago, efectivo recibido y vuelto, y
     el botón principal "Confirmar pago y cerrar pedido" (`settle_order`). Debe conservar la idempotencia
     actual (`paymentId`).
   - Acciones secundarias: "Imprimir cuenta", "Anular pedido" (`CancelOrder`) y "Ver mesa" (lleva al
     pedido en Salón, solo si el rol tiene acceso a ese espacio).
   - Al terminar muestra la confirmación con el vuelto y vuelve a la cola.
4. **Turno** (`/caja/turno`): `ShiftPanel` y `CashMovements` en una sola pantalla. Muestra el detalle por medio
   de pago, los movimientos y el historial de los últimos 20 cierres.
5. **Ventas del turno** (`/caja/ventas`): `sales_history` acotado al turno abierto, con el detalle de cada
   cobro. El cajero no puede devolver pagos; el admin en modo caja sí (`RefundForm`).
6. **Disponibilidad** (`/caja/disponibilidad`): lista de productos con un interruptor de disponibilidad
   (`changeProductAvailability`), buscador y filtro "solo agotados".

**Criterios de aceptación**
- Un cobro en efectivo con vuelto y uno con tarjeta y propina del 10 % funcionan de punta a punta, y el
  pedido desaparece de la cola.
- Si no hay turno abierto, no se puede llegar a "Confirmar pago".
- Un doble clic o un reintento no duplica el pago (se verifica en `payments`).
- `CashierPage` y `CheckoutPanel` dejan de usarse dentro de la mesa.

---

### Fase 5 · Espacio Administración

**Objetivo:** que el admin entienda el día de un vistazo y tenga la configuración ordenada.

**Pantallas**

1. **Resumen del día** (`/admin`): usa `admin_day_summary`, se refresca cada 60 s y tiene un selector de
   fecha (hoy por defecto).
   - **Indicadores:** cobrado (con propina), número de cobros, ticket promedio, propinas, mesas ocupadas de
     cuántas hay y estado del turno.
   - **Alertas:** lista priorizada. Cada alerta lleva una acción directa, por ejemplo "Ver pedido",
     "Revisar mesa" o "Ver cierre".
   - **Ventas por hora:** gráfico de barras simple (decisión D2 sobre la librería).
   - **Más vendidos:** los 5 primeros.
   - **Actividad reciente:** usa `recent_activity`, con texto legible y hora.
   - **Accesos directos:** "Trabajar como mesero" y "Trabajar en caja", que cambian de espacio.
2. **Salón** (`/admin/salon`): `TablesPage` y `TableForm`, más agrupación por zona y estado en vivo desde
   `open_orders_board`. Incluye "Revisar y corregir estado" (`ReconcileTable`).
3. **Carta** (`/admin/carta`): pestañas Productos, Categorías (con destino de impresión) y Opciones y
   extras. Integra `ModifiersPage`.
4. **Equipo** (`/admin/equipo`): `StaffPage` e `InviteEmployee`. Agrega "última actividad", tomada de
   `recent_activity` o de un campo derivado.
5. **Ventas e informes** (`/admin/ventas`), con pestañas:
   - Cobros: `SalesPage` actual, con devoluciones.
   - Cierres de caja: el historial de `cash_shifts` con sus diferencias.
   - Anulaciones: pedidos `CANCELLED` con motivo, quién y cuándo. Requiere un select con RLS de admin, que ya
     existe.
   - Devoluciones.
6. **Configuración** (`/admin/configuracion`): nombre del restaurante (`tenants.name`), destinos de impresión
   por categoría y, si se aprueba D5, el umbral de "pedido olvidado".

**Criterios de aceptación**
- El resumen coincide con Ventas para el mismo día.
- Un pedido vacío abierto hace más de 30 minutos aparece como alerta y la acción lleva a la mesa.
- Ninguna pantalla de `/admin` se puede abrir con las cuentas de mesero o cajero.

---

### Fase 6 · Diseño visual

**Objetivo:** con la estructura ya estable, definir y aplicar la dirección visual una sola vez.

**Alcance**
1. **Dirección visual:** tipografía, paleta (manteniendo el verde de marca `#166354` o redefiniéndolo),
   densidad por espacio (Salón con objetivos grandes, Admin más denso) y acento de color por espacio para el
   selector. Se recomienda usar el skill `impeccable` (o `frontend-design`) para proponer dos o tres
   direcciones y elegir antes de implementar.
2. Actualizar los tokens en `src/index.css` y las primitivas de `components/ui`. Si las fases 3 a 5 usaron las
   primitivas, el cambio se propaga solo.
3. Revisar estados vacíos, de error y de carga, el foco visible, el contraste AA y el modo táctil.
4. *(Opcional)* Modo oscuro para Salón, útil en un comedor con poca luz.
5. Rediseñar las páginas públicas: `Home`, `Login` y `AcceptInvitation`.
6. Escribir `docs/DESIGN.md` con el sistema resultante.

**Criterios de aceptación:** las pantallas de los tres espacios se revisan en 375 px, 768 px y 1280 px; no
quedan clases de color sueltas fuera de los tokens.

---

### Fase 7 · Tiempo real y pulido

Se hace en dos sesiones, en este orden, cada una con su rama y su PR hacia `develop`.

#### Fase 7A · Calidad

**Objetivo:** que GitHub revise cada PR y que los flujos críticos estén cubiertos antes de tocar el tiempo real.

1. **Dependencias:** corregir las 15 vulnerabilidades de `npm audit` (1 crítica, 5 altas, 9 moderadas; en producción solo
   afecta `react-router`). Todas tienen arreglo sin cambio de versión mayor: `npm audit fix`, nunca `--force`.
2. **Pruebas de punta a punta (D4)** con Playwright en `e2e/`, contra Supabase local y las cuentas de `seed.sql`:
   - tomar pedido: abrir mesa, agregar productos (uno con opciones), enviar, marcar servido y pedir la cuenta (375 px);
   - cobrar: abrir turno, cobrar en efectivo con vuelto y con tarjeta y 10 % de propina;
   - cerrar turno con diferencia y verla en Cierres de caja;
   - accesos: cada rol cae en su espacio y no abre los ajenos;
   - devolución del admin visible en Resumen y Ventas.

   Deben negarse a correr si la URL de Supabase no es local, partir de una base recién reiniciada y ubicar los
   elementos por rol y nombre accesible. `npm test` no debe recoger estos archivos.
3. **CI** en GitHub Actions, en PR y push a `develop` y `main`: un trabajo con `npm ci`, lint, `npm test` y build; otro que
   levanta Supabase local y corre `db:test` y las pruebas de punta a punta. Sin secretos ni conexión a producción.
4. **Proteger `main` y `develop`** exigiendo el CI. Lo configura el usuario en GitHub.

**Criterios de aceptación:** `npm audit` sin vulnerabilidades altas ni críticas; los flujos pasan dos veces seguidas en
local; el CI pasa en el PR y falla si se rompe una prueba.

#### Fase 7B · Tiempo real y avisos

**Objetivo:** que los cambios de un equipo se vean en los demás en un par de segundos, sin actualizar a mano.

1. **Migración:** agregar `order_items` y `dining_tables` a la publicación `supabase_realtime` (`orders` ya está), con
   prueba y reversión. No se relaja ninguna política.
2. **El evento es solo una señal:** al recibir un cambio se vuelve a pedir la consulta de siempre (`open_orders_board`,
   etc.). Nunca se arma la pantalla con los datos del evento. Los eventos seguidos se agrupan en una sola recarga.
3. **Un canal por sesión**, compartido por las pantallas y cerrado al salir. Lo usan Mis mesas, Salón, Pedido, Cola de
   cobros, Cobro, y el Salón y el Resumen de Administración. Se conserva `useResource` (D6: sin TanStack Query).
4. **El sondeo queda como respaldo** y cubre los cortes. Al reconectar o volver a la pestaña se recarga de inmediato.
5. **Avisos en pantalla**, calculados al comparar dos lecturas del tablero con una función pura y probada:
   - Caja: "La mesa 4 pidió la cuenta".
   - Salón: "Pedido de la mesa 2 enviado", solo para quien atiende la mesa.
   - La primera carga no avisa, un cambio no avisa dos veces y no se avisa en el equipo que hizo la acción.
6. **Sonido opcional en Caja:** tono corto al pedirse una cuenta. Viene apagado, se activa con un botón y se recuerda por
   equipo. Sin archivos de audio de terceros.

**Criterios de aceptación**
- Con dos sesiones abiertas, pedir la cuenta en Salón aparece en la Cola de cobros en menos de 3 segundos, con su aviso.
- Con Realtime cortado, las pantallas siguen actualizándose por sondeo.
- No llegan eventos de otro restaurante (probado con `admin@otro.test`).
- Actualizar una pantalla no borra lo que el usuario está escribiendo ni cierra un diálogo abierto.

**Para después de la fase 7 (sin decidir):** publicar la app en internet. La PWA ya está (ver "Notas entre fases").

---

## 7. Decisiones abiertas

| # | Decisión | Recomendación |
|---|---|---|
| D1 | ¿El cajero tiene acceso al espacio Salón? (hoy tiene `createOrders` y `editOtherOrders`) | **Aprobada (2026-12-08):** sí, con Caja como espacio por defecto; sirve para pedidos en el mesón y para supervisar. |
| D2 | ¿Librería de gráficos para "ventas por hora"? | **Aprobada (2026-12-09):** ninguna; barras en CSS o SVG hechas a mano (un solo gráfico). Revisar si se piden más. |
| D3 | ¿Librería de iconos? | **Aprobada (2026-12-08):** `lucide-react`, liviana, se importa por icono y tiene buen estilo de línea. |
| D4 | ¿Pruebas de componentes y end-to-end? | **Aprobada (2026-12-10):** Playwright para los flujos críticos, en local y en el CI (fase 7A). Se mantiene `node:test` para la lógica pura, sin Vitest ni Testing Library. |
| D5 | ¿Configuración del restaurante (`tenants.settings jsonb`)? | **Aprobada (2026-12-08):** sí, solo con `stale_order_hours` (4 si falta). La base y el tipo se agregaron en la fase 2; la pantalla llega en la fase 5. |
| D6 | ¿Librería de datos (TanStack Query) en vez de `useResource`? | **Decidida (2026-12-10):** no; con Realtime como señal de recarga, `useResource` basta. |
| D7 | ¿Dónde viven las cuentas de prueba? | Ver §8. |

---

## 8. Datos y cuentas de prueba

- **Desarrollo en Supabase local:** `supabase/seed.sql` crea "Restaurante Piloto (local)" con cuentas
  `admin@piloto.test`, `mesero@piloto.test` y `cajero@piloto.test`, y un segundo restaurante
  (`admin@otro.test`) para probar el aislamiento entre locales. La contraseña de estas cuentas locales está en
  `seed.sql`; solo existen en el Docker del equipo y no sirven en producción. Ahí sí se pueden crear y borrar
  datos libremente (`npm run db:reset` deja todo como al inicio).
- **En producción** el restaurante "Restaurante Piloto" se usa para pruebas finales.
- **En producción se necesitan tres cuentas**, una por rol: admin, mesero y cajero.
  - Las contraseñas **no** van al repositorio. Se guardan en el gestor de contraseñas del usuario.
  - Sí se puede anotar en `.env.example.local` (ignorado por git, patrón `*.local`) qué correo corresponde a
    cada rol.
- **Las sesiones no crean cuentas ni fijan contraseñas.**
  - Si falta una cuenta, se le pide al usuario que la cree desde el panel de Supabase o con "Invitar
    empleado".
  - La sesión solo puede asignar el perfil y el rol con SQL, y solo con la confirmación del usuario.
- **Para datos de demostración** (pedidos abiertos, cobros, un cierre con diferencia) conviene tener un script
  `supabase/seed_demo.sql`, idempotente y acotado al restaurante piloto, que se corre a pedido.
- **Mesas y pedidos de prueba:** se usan pedidos nuevos. No se borran ni editan registros de auditoría.

---

## 9. Cómo trabajar por sesiones

Cada sesión:
1. Lee `docs/plan-rediseno-por-rol.md` y `.claude/CLAUDE.md` (cuando exista).
2. Trabaja en una rama propia: `feature/rediseno-fase-N-<nombre>`, creada desde `main` después de integrar la
   fase anterior de la que depende.
3. Toca solo los archivos de su fase (§5). Si necesita cambiar algo compartido, lo anota en "Notas entre
   fases" (abajo) en lugar de cambiarlo por su cuenta.
4. Antes de terminar corre `npm run lint && npm test && npm run build` y hace la verificación manual de su
   fase.
5. Aplica migraciones a Supabase solo con la confirmación explícita del usuario y revisa los advisors después.
6. Actualiza este documento: marca la fase y anota las desviaciones del plan.

**Paralelismo posible:** las fases 3, 4 y 5 pueden ir en sesiones simultáneas una vez integradas las fases 0, 1 y 2.
Las fases 0, 1 y 2 van en serie.

### Estado

| Fase | Estado | Rama / PR | Notas |
|---|---|---|---|
| 0 · Base técnica | Hecha | PR #1 (fusionado en `main`) | Verificado desde un clon limpio: `npm ci`, lint, tests, build, `db reset` y 15/15 pruebas SQL. Repo público `GueloCas/restaurant-pos-frontend`; el usuario decidió subir el historial con `.env`, que solo tiene la clave publishable. Pendiente para más adelante: CI y proteger `main` (fase 7 si no antes). Rama de integración: `develop` |
| 1 · Espacios y rutas | Hecha | `feature/rediseno-fase-1-espacios` (PR hacia `develop`) | Lint, 43 tests y build en verde. Probado en local con las tres cuentas en 375 y 1280 px (y la cabecera de Salón en 360 px): accesos, redirecciones, selector, último espacio, cajón y sin scroll horizontal |
| 2 · Datos para tableros | Hecha y aplicada en producción | `feature/rediseno-fase-2-datos` | Lint, 50 tests, build y 20/20 pruebas SQL en verde. Historial de producción reparado y 5 migraciones aplicadas (2026-12-08). Advisors de seguridad sin avisos nuevos (queda "leaked password protection", anterior). La rama salió de `feature/rediseno-fase-1-espacios` porque `develop` aún no tenía la fase 1 |
| 3 · Salón | Hecha | `feature/rediseno-fase-3-salon` | Lint, 59 tests y build en verde; sin cambios en la base. Probado en local en 375 px con mesero (flujo completo y pedido ajeno en consulta, rechazado también por la base) y con admin en modo Salón. Mis mesas también en 1280 px |
| 4 · Caja | Hecha; migración sin aplicar en producción | `feature/rediseno-fase-4-caja` | Lint, 64 tests, build y 21/21 pruebas SQL en verde. Probado en local con cajero y admin en 375 y 1280 px: efectivo con vuelto, tarjeta con 10 %, doble clic y reintento sin duplicar, bloqueo sin turno, devolución solo del admin, movimiento y cierre con diferencia |
| 5 · Admin | Hecha; sin cambios en la base | `feature/rediseno-fase-5-admin` | Lint, 77 tests y build en verde. Probado en local con admin en 375, 768 y 1280 px (sin scroll horizontal): Resumen igual a Ventas el mismo día con una devolución de por medio, pedido vacío de 47 min como alerta que lleva a la mesa en Salón, guardado de Configuración conservando otras claves, y mesero y cajero devueltos a su espacio desde todas las rutas de `/admin` |
| 6 · Diseño visual | Hecha; sin cambios en la base | `feature/rediseno-fase-6-visual` | Lint, 77 tests y build en verde. Probado en local con admin y cajero en 375, 768 y 1280 px (sin scroll horizontal ni controles bajo 44 px en las rutas de Salón, Caja y Administración, más Home, Login y AcceptInvitation); guardado de Configuración, Carta (producto e interruptor) y Equipo; vista previa de impresión; error de Login. Sin clases de color fuera de los tokens (salvo el ticket impreso) |
| 7A · Calidad (CI, e2e, dependencias) | Hecha; sin cambios en la base | `feature/rediseno-fase-7a-calidad` | `npm audit` en 0 (15 vulnerabilidades corregidas con `npm audit fix`, sin `--force`). Playwright en `e2e/`: 27 pruebas en 5 archivos, verdes dos veces seguidas en local; `npm run test:e2e`. CI en `.github/workflows/ci.yml`. Lint, 80 tests y build en verde. Falta que el usuario proteja `main` y `develop` (ver notas) |
| 7B · Tiempo real y avisos | Hecha; migración sin aplicar en producción | `feature/rediseno-fase-7b-tiempo-real` | Lint, 104 tests, build y 22/22 pruebas SQL en verde; `npm run test:e2e`: 35 pruebas (8 nuevas en `e2e/tiempo-real.spec.ts`), verdes dos veces seguidas. Probado en local en 375 y 1280 px: los avisos van en la franja inferior y no tapan botones al llegar al final de la página. Un canal por sesión (se cierra al salir y no se duplica al cambiar de espacio). Falta el CI del PR y aplicar las migraciones en producción (ver notas) |

### Notas entre fases

_(Cada sesión agrega aquí los cambios que afectan a otras fases.)_

**Fase 0 (2026-12-08)**
- Esquema versionado: `supabase/migrations/20261208020000_baseline_schema.sql` es un volcado completo de
  `public` y `private` de producción (sin datos) y reemplaza a las 19 migraciones antiguas, que quedan como
  referencia en `supabase/history/` (no se aplican). Las migraciones nuevas van en `supabase/migrations/` con
  fecha posterior. Falta reparar el historial de producción antes del primer `db push` (ver paso 10).
- El volcado no traía los `REVOKE` de producción (pg_dump compara con los permisos por defecto de Postgres, no
  con los de Supabase), así que en local `anon` y `authenticated` quedaban con todos los permisos. Se agregó un
  `REVOKE ALL` antes de los `GRANT` del baseline; los permisos de tablas, columnas y funciones quedaron iguales
  a producción (comparados con md5). Si se vuelve a generar un volcado, hay que repetir ese bloque.
- Las 15 pruebas SQL pasan en local (`npm run db:test`). Cuatro estaban desactualizadas desde
  `shared_cash_shifts` y `record_payment_refunds` (cobrar exige turno abierto; la devolución va por
  `refund_payment`) y se ajustaron.
- Supabase local con `supabase/seed.sql` (cuentas `*@piloto.test`); `npm run dev` apunta a local y
  `npm run dev:prod` a producción.
- Pruebas SQL en `supabase/tests/` y reversiones en `supabase/rollbacks/`. `database/` queda como archivo local.
- Cliente tipado: `createClient<Database>()` con `src/lib/database.types.ts`. Para las RPC `jsonb` se usa
  `jsonObject()` y para los argumentos que aceptan `null`, `nullableArg()` (`src/lib/rpc.ts`).
- `src/lib/format.ts` reemplazó todos los `Intl.*Format` de los componentes. Las horas siguen el formato de
  es-CL (12 horas, "6:05 p. m."), igual que antes.
- `src/lib/useResource.ts` ya se usa en `CashierPage`. Las demás pantallas se migran al tocarlas.
- `src/components/ui/`: `Button`, `Card`, `Badge`, `StatTile`, `PageHeader`, `LoadingState`, `ErrorState`,
  `EmptyState`, `Tabs` (+ `tabPanelProps`) y clases (`buttonClass`, `cardClass`, `fieldClass`, `toneClass`).
  Todavía no reemplazan las clases de las pantallas existentes: eso lo hacen las fases 3 a 5 al rehacerlas.
- `.env` salió del índice (sigue en el historial desde `94b97a0`) y hay `.env.example`.
- La Edge Function `invite-employee` publicada (v3) ya tiene el chequeo de `is_active`; no hubo que desplegar.
- Instrucciones para sesiones en `.claude/CLAUDE.md`.

**Dirección visual (2026-12-08, antes de la fase 1)**
- El sistema de diseño se define **antes** de las fases 1 a 5, no en la fase 6. El resultado quedará en
  `docs/DESIGN.md`.
- Dirección elegida: **"Tablero de salidas"**.
  - Las listas de trabajo (Cola de cobros, Mis mesas, Salón) son tableros ordenados por urgencia, con columnas
    fijas y cifras tabulares.
  - La barra de turno es un "pase": etiquetas pequeñas sobre valores grandes.
  - Colores: tinta casi negra cálida, fondo gris neutro y superficies blancas. Ámbar solo para "pide atención o
    cambió" (lo que cambia queda en ámbar hasta que se abre), verde para "Cobrar" y rojo para "no se puede cobrar".
  - En el celular, las filas pasan a tarjetas apiladas sin perder el orden.
- Estilo neutro: la app sirve para cualquier restaurante, sin motivos de un tipo de cocina.
- **Orden acordado:** primero se aplican los tokens en `src/index.css`, se ajustan las primitivas de
  `components/ui` y se escribe `docs/DESIGN.md`; después empieza la fase 1, que arma los layouts con ese estilo.
- **Navegación (decisión del usuario):** se mantiene la del plan: menú lateral fijo en Admin (cajón en móvil),
  menú lateral compacto en Caja y barra inferior de 3 pestañas en Salón. La barra superior de tinta del mock
  no se usa como navegación; del mock se toman tamaños, colores, tipografía y el pase del turno (bajo la
  cabecera de Caja, fase 4).
- Hoy **ninguna pantalla usa las primitivas de `components/ui`**. Las fases 3 a 5 deben construir sobre ellas
  para que los cambios de tokens se propaguen.

**Sistema de diseño aplicado (2026-12-08, rama `feature/diseno-tokens`)**
- Reglas completas en `docs/DESIGN.md`. Tokens en `src/index.css`; fuentes Barlow y Barlow Semi Condensed.
- **Fase 1:** cada layout pone `data-space="salon" | "caja" | "admin"` en su contenedor raíz; con eso cambian
  `min-h-control`, `h-row`, `p-pad` y `gap-stack`. Sin el atributo rige la densidad de Caja. Un `Modal` fuera
  del contenedor no la hereda.
- **Fase 1:** `primary` ahora es tinta, no verde. La navegación activa se marca en tinta; el ámbar es solo "pide
  atención o cambió" y el relleno verde solo "Cobrar" (`Button variant="go"`).
- Cambios aditivos en `components/ui`: variante `go`, tono `attention`, `labelClass` y `figureClass`.
  `PageHeader` muestra `eyebrow` bajo el título; en pantallas nuevas conviene no usarlo.
- Colores de estado de mesa actualizados en `features/tables/model.ts` y `CashierPage` (solo clases).
- Las pantallas actuales siguen con sus clases: `CheckoutPanel` aún confirma el pago con botón de tinta (la fase 4
  usa `go`). La fila que queda en ámbar hasta abrirse es de las fases 3 y 4.
- La fase 6 ya no define la dirección visual: le quedan la revisión de estados y contraste, las páginas públicas
  y el modo oscuro opcional.

**Fase 1 (2026-12-08, rama `feature/rediseno-fase-1-espacios`)**
- Reglas en `src/lib/workspaces.ts` (`navFor`, `resolveHome`, `legacyPath`, `modeLabel`). Layouts y piezas
  compartidas en `src/workspaces/`; rutas en `src/routes/`. `ProtectedRoute` recibe `workspace` (ya no
  `permission`) y no muestra "sin acceso": redirige.
- Rellenos que cada fase reemplaza:
  - **Fase 3:** `salon/pages/MyTables.tsx` (inicio provisional) y `TablesPage`/`TableDetailPage` en `/salon/mesas`.
    `TableDetailPage` ahora acepta `tableId` y `back`.
  - **Fase 4:** `/caja` es `CashierPage` (conserva su `ShiftPanel`); `/caja/turno` es `ShiftPanel`; `/caja/ventas`
    es `SalesPage` completo, no solo el turno; `/caja/disponibilidad` es la carta. `/caja/cobro/:orderId`
    (`caja/pages/Checkout.tsx`) busca la mesa del pedido y muestra `TableDetailPage` con su `CheckoutPanel`, así
    que muestra el pedido **activo de la mesa**: con un enlace viejo puede no ser el de la URL.
  - **Fase 4:** el pase del turno va en el contenedor `data-slot="shift-pass"` de `CajaLayout`; hoy solo enlaza a
    `/caja/turno`. La etiqueta "Modo caja" está dentro de ese contenedor desde `md`: hay que conservarla.
  - **Fase 5:** `admin/pages/Summary.tsx` y `Settings.tsx` son provisionales. En `/admin/salon`, "Ver detalle"
    lleva a `/salon/mesas/:id`, así que el admin cambia a Salón (y ese queda como último espacio). Si la gestión
    de mesas debe quedarse en Administración, hace falta una ruta de detalle propia.
- `MenuPage` (`?tab=opciones`) muestra `ModifiersPage` en `/admin/carta`, `/salon/carta` y
  `/caja/disponibilidad`. `/catalogo/opciones` lleva al cajero y al mesero a su espacio (no a
  `/admin/carta`, que no pueden abrir), para que el cajero siga marcando opciones agotadas. **Fases 3 a 5:** al
  rehacer estas pantallas no perder esa función.
- En pantallas de menos de 768 px, Caja cambia el menú lateral compacto por una barra inferior de 4 ítems
  ("Agotados" es `/caja/disponibilidad`).
- El selector muestra el nombre del espacio, sin color de acento (sigue sin decidirse, ver `docs/DESIGN.md`).
- `Brand` acepta `compact` (solo el isotipo). Se agregó `lucide-react`.
- Las páginas montadas como relleno conservan sus encabezados y clases antiguas.

**Decisiones antes de las fases 3 a 5 (2026-12-09)**
- **Orden:** una fase a la vez: 3 → 4 → 5. Cada una parte de `develop` con la anterior ya fusionada. Esto
  reemplaza el "paralelismo posible" de §9.
- **Fase 4:** se agrega la hora real en que se pidió la cuenta (`orders.bill_requested_at`, la fija
  `request_order_bill`, y `open_orders_board` la devuelve). La Cola de cobros ordena y muestra la espera desde
  esa hora. Migración nueva con su prueba y reversión.
- **Fase 4:** el cobro (`/caja/cobro/:orderId`) se arma con piezas propias y deja de usar `TableDetailPage`.
- **Fase 5:** en `/admin/salon`, ver un pedido lleva a Salón (la operación vive ahí; Administración solo
  configura mesas). "Última actividad" en Equipo queda fuera por ahora.
- **Diseño:** el selector de espacio muestra solo el nombre, sin color de acento por espacio.

**Fase 2 (2026-12-08, rama `feature/rediseno-fase-2-datos`)**
- Migraciones `20261208030000` a `20261208030400`, cada una con prueba y reversión, **aplicadas en producción**
  el 2026-12-08. Las reversiones van en orden inverso.
- El historial de producción quedó reparado (paso 10 de la fase 0): las próximas migraciones se aplican directo
  con `npx supabase db push --linked`, siempre con confirmación.
- Tipos de dominio en `src/features/dashboard/model.ts` (`BoardOrder`, `StaffMember`, `DaySummary`,
  `DashboardAlert`, `ActivityEvent`, `TenantSettings`); las fases 3 y 4 los importan desde ahí aunque la carpeta
  sea de la fase 5. Cambios solo aditivos sin coordinar.
- Servicios: `fetchOpenOrdersBoard(signal)` (`features/orders/service.ts`), `fetchStaffDirectory(signal)`
  (`features/staff/service.ts`), `fetchDaySummary(day, signal)` y `fetchRecentActivity(limit, signal)`
  (`features/dashboard/service.ts`). Modelo: `alertText`, `activityText`, `dashboardError`, `staleOrderHours`,
  `validStaleOrderHours`. Todavía no hay pantallas que los usen.
- `src/lib/database.types.ts` se regeneró desde producción (`gen types typescript --linked`). El generador
  contra la base local entrega el archivo sin formato y sin `__InternalSupabase`.
- Desviación: `staff_directory` sigue el patrón del repo (función definer en `private` y envoltorio invoker en
  `public`), en vez de ser definer en `public`. Las demás RPC nuevas son invoker.

**Para las fases 3 y 4 (`open_orders_board`)**
- Todos los roles ven todos los pedidos abiertos; vienen ordenados (cuenta solicitada primero, luego antigüedad).
  Un usuario inactivo recibe una lista vacía, no un error. "Mis mesas" filtra por `waiter_id` en el frontend.
- `items_pending`, `items_sent` e `items_served` cuentan **líneas** no anuladas, no unidades. "Sin productos" es
  la suma de los tres en 0; "Pendientes sin enviar" es `items_pending > 0`.
- Columna agregada al plan: `oldest_pending_at`, para el aviso "sin enviar hace más de 5 minutos" (fase 3).
- `waiter_id` y `waiter_name` pueden ser `null` (los tipos generados no lo dicen; `BoardOrder` sí).
- **No existe la hora en que se pidió la cuenta.** "Tiempo de espera" (fase 4) es desde `created_at`, que es la
  apertura del pedido. Si se quiere la hora real, hace falta una migración nueva.
- El tablero no trae pagos parciales: el saldo se sigue calculando en el cobro.

**Para la fase 4**
- `recent_activity` también lo puede usar el cajero. La barra de turno sigue con `cash_shift_state()`;
  `admin_day_summary` es solo del admin.

**Fase 3 (2026-12-09, rama `feature/rediseno-fase-3-salon`)**
- Pantallas en `src/workspaces/salon/pages/`: `MyTables`, `Floor`, `OrderScreen` y `Menu`. La bandeja de
  pendientes se dibuja sobre la barra inferior con `SalonDockContext` (`salon/dock.ts`).
- Componentes en `features/orders/components/`: `MenuPicker`, `ModifierSheet`, `PendingTray`, `SentItemsList`,
  más `AddProducts`, `LineDetails`, `QuantityStepper` y el hook `useOrderActions`. La lógica pura está en
  `features/orders/model.ts`.
- Cambios aditivos en lo compartido: primitiva `Chips`, `Modal sheet` (hoja inferior) y `OrderPrint` acepta
  `className`. `CancelOrder` usa ahora `Button`.
- La marca ámbar "Nuevo" (cambió y nadie lo abrió) está en `features/orders/seen.ts`; se guarda por usuario en
  `localStorage` de cada equipo, no en la base.
- "N por enviar" cuenta líneas, igual que `open_orders_board`.
- Salón es una cuadrícula por zona en orden fijo de mesa (así lo pide la fase), no un tablero por urgencia; la
  urgencia se ve en el color de cada mesa y en Mis mesas.
- Se puede agregar productos después de pedir la cuenta (la base lo permite, como antes): la mesa sigue en
  "Cuenta solicitada".

**Para la fase 4 (desde la fase 3)**
- `TableDetailPage`, `OrderEditor` y `CheckoutPanel` solo los usa `/caja/cobro/:orderId`. Al armar el cobro
  propio se pueden borrar `TableDetailPage` y `OrderEditor`; `DispatchHistory`, `CancelOrder` y
  `ReconcileTable` los sigue usando Salón.
- Salón también usa `requestBill`, `paymentError` y `OrderPrint`: no cambiar sus firmas sin revisar
  `OrderScreen`.
- "Ir a cobrar" aparece para admin y cajero en todo pedido abierto, aunque esté vacío, tenga pendientes o no
  haya turno: el cobro debe explicar esos casos.
- Para el detalle de solo lectura sirven `lineViews` y `SentItemsList` (`includePending`, sin `onServe`). Para la
  Cola de cobros: `lineCount`, `useChangedOrders` y el patrón de filas de `MyTables`.
- Si `open_orders_board` cambia su orden por `bill_requested_at`, Mis mesas lo hereda (conserva el orden de la
  base). Los campos nuevos de `BoardOrder` deben ser aditivos.
- `/caja/disponibilidad` sigue siendo `MenuPage`.

**Para la fase 5 (desde la fase 3)**
- Salón ya no usa `TablesPage` ni `MenuPage`: `TablesPage` queda solo en `/admin/salon` (su "Ver detalle" abre el
  pedido en Salón) y `MenuPage` en `/admin/carta` y `/caja/disponibilidad`.
- `/salon/carta?tab=opciones` muestra `ModifiersPage` (es donde admin y cajero marcan opciones agotadas desde
  Salón). Si se integra en la carta de Administración, mantener ese componente utilizable desde Salón.
- `/salon/carta` es de consulta y usa `fetchCatalog` y `MenuPicker`; la disponibilidad de productos ya no se
  cambia desde Salón.
- `ReconcileTable` se usa en `OrderScreen` y conserva sus clases antiguas.

**Para la fase 5**
- `admin_day_summary(p_day)`: `p_day` acota `sales`, `by_hour` y `top_products`. `floor`, `shift` y `alerts`
  son **del momento actual** aunque se elija otra fecha, y `CANCELLATIONS_TODAY` siempre es de hoy.
- `sales.collected`, `tips`, `refunded` y `count` salen de `sales_history`. `count` incluye los cobros devueltos
  (igual que "N pagos" en Ventas); para "número de cobros" vigentes está `completed_count`, y `average_ticket` es
  `null` sin cobros.
- `by_hour` trae solo las horas con cobros: el gráfico debe rellenar las demás. `top_products` ordena por
  cantidad, usa el nombre actual del producto y cuenta pedidos cerrados según el día de su último cobro.
- Alertas: `entity_id` es el pedido (`STALE_ORDER`, `EMPTY_ORDER`), la mesa (`TABLE_MISMATCH`) o el turno
  (`SHIFT_DIFFERENCE`). Para "Ver pedido" o "Revisar mesa" usa `params.table_id`. Un pedido vacío y antiguo genera
  `EMPTY_ORDER` y `STALE_ORDER`.
- `recent_activity(p_limit)` (1 a 100) omite totales y propina del pedido, mesas que pasan a ocupada o libre
  (incluida la corrección manual de estado) y el pago marcado como devuelto. Trae `actor_id`; no hay una consulta
  de "última actividad" por empleado: con este feed solo se ve quien aparece entre los últimos 100 eventos, así
  que para Equipo probablemente haga falta una migración.
- Configuración (D5): se guarda con un `update` a `tenants.settings` (la RLS solo deja al admin de ese
  restaurante; la base exige un entero entre 1 y 168). Al guardar, conserva las otras claves del objeto y confirma
  que se actualizó una fila: para otros roles el `update` no da error, afecta 0 filas.

**Fase 4 (2026-12-09, rama `feature/rediseno-fase-4-caja`)**
- Migración `20261209010000_order_bill_requested_at` (con prueba y reversión): columna `orders.bill_requested_at`,
  la fija `request_order_bill` y `open_orders_board` la devuelve (campo nuevo al final) y ordena por ella las
  cuentas pedidas. El trigger `guard_bill_requested_at` impide que un cliente la elija, borre o mueva. Pedir la
  cuenta otra vez conserva la hora; si la mesa había vuelto a "ocupada", la renueva.
- Cuentas pedidas antes de la migración: se rellenan desde `operation_events` (último paso de la mesa a
  "Cuenta solicitada"). Ese relleno agrega eventos de auditoría sin autor sobre `orders`; no edita ninguno. Sin
  registro, queda `null` y la cola muestra la espera "desde que se abrió".
- **Aplicar la migración antes de publicar este frontend.** Hasta entonces `database.types.ts` tiene los dos
  campos agregados a mano; se regenera desde producción después del `db push`.
- Pantallas en `src/workspaces/caja/pages/`: `Queue`, `Checkout`, `Shift`, `ShiftSales`, `Availability`. La barra
  es `ShiftPass`, el bloqueo sin turno es `ShiftRequired` y el estado del turno se comparte con `useCajaShift`.
- Se borraron `TableDetailPage`, `OrderEditor`, `CheckoutPanel`, `CashierPage` y `ShiftPanel`.
- Desviaciones: en la cola, los pedidos que no se pueden cobrar dicen "Revisar" (sin verde) en vez de "Cobrar";
  Ventas del turno lee `payments` por `cash_shift_id` en lugar de `sales_history`, que solo filtra por fecha (un
  turno puede cruzar la medianoche o compartir día con otro); tras cobrar, se vuelve a la cola con un botón, para
  que no se pierda el vuelto. Sin turno abierto, Ventas del turno queda vacía.
- Cambios aditivos en lo compartido: `Chips` acepta `wrap`, `OrderPrint` acepta `label`, `WorkspaceMain` acepta
  `context` y `BoardOrder` tiene `bill_requested_at`. `requestBill`, `paymentError` y `settle_order` no cambiaron.

**Para la fase 5 (desde la fase 4)**
- El detalle de un pedido cobrado (con devoluciones) salió de `SalesPage` a
  `features/sales/SaleDetailModal.tsx`; lo usan `/admin/ventas` y `/caja/ventas`. `RefundForm` usa `Button`. Caja
  depende de ambos: si cambian, revisar `ShiftSales`.
- `/caja/ventas` ya no es `SalesPage`: el historial por fechas queda solo en `/admin/ventas`.
- "Cierres de caja": reutiliza `features/shifts/ShiftHistory` (recibe `cash_shift_state().history`, últimos 20),
  `ShiftTotalsTable` y `MovementList`.
- `MenuPage` queda solo en `/admin/carta`. `/caja/disponibilidad` usa `workspaces/caja/pages/Availability`, que
  muestra `ModifiersPage` con `?tab=opciones` (también lo usa Salón): al integrarla en Administración, mantenerla
  utilizable desde ambos. `ModifiersPage` conserva sus clases antiguas y el enlace "Volver al catálogo".
- La alerta de pedidos o la actividad del admin pueden usar `bill_requested_at` si necesitan la espera de una
  cuenta; `admin_day_summary` no cambió.

**Fase 5 (2026-12-10, rama `feature/rediseno-fase-5-admin`)**
- Sin migraciones ni cambios en la base. Todo sale de RPC y consultas que la RLS del admin ya permitía; los nombres de
  quien anuló o devolvió se resuelven con `staff_directory` (`orders.cancelled_by` apunta a `auth.users`, no a `profiles`).
- Pantallas en `src/workspaces/admin/pages/`: `Summary` (con `HourChart`), `Floor`, `Menu` (+ `Categories`), `Sales`,
  `Settings`. Equipo sigue en `features/staff/StaffPage`. Se borraron `CatalogPage`, `TablesPage`, `MenuPage` y `Shortcuts`.
- Pestañas por URL: `/admin/carta?tab=categorias|opciones` y `/admin/ventas?tab=cierres|anulaciones|devoluciones`
  (sin `tab` es la primera). `/catalogo/opciones → /admin/carta?tab=opciones` sigue valiendo.
- `ModifiersPage` acepta `embedded` (pestaña de Carta: sin título ni enlace de vuelta). Sin él conserva el título y el
  enlace "← Volver a los productos" que usan Salón y Caja; su API no cambió.
- Resumen: las alertas, "El local, ahora" y la actividad son del momento actual; con otra fecha, un aviso lo dice. Un
  pedido vacío y viejo trae `EMPTY_ORDER` y `STALE_ORDER`: se muestra solo la primera (`visibleAlerts`). "Ver pedido" y
  "Revisar mesa" abren `/salon/mesas/:id` (el admin cambia a Salón y ese queda como último espacio).
- Ventas por hora: el tramo es 9 a 22 h y se amplía si hubo cobros fuera de él (`hourBars`).
- Cierres de caja usa `ShiftHistory` con `cash_shift_state().history`: solo los últimos 20. Cobros, Anulaciones y
  Devoluciones comparten un rango de fechas (hora de Chile; `chileRange` respeta el cambio de hora) y paginan de a 20.
- Configuración: `saveTenant` lee la configuración justo antes, cambia solo `stale_order_hours` y exige exactamente una fila
  actualizada. El destino de impresión de cada categoría se cambia ahí (guardado al elegir) y también en Carta › Categorías.
- Cambios aditivos en lo compartido: primitivas `Field` (rótulo que envuelve al control) y `Notice` (`role=status` o
  `alert`); `ReconcileTable` acepta `className` (por defecto el `mt-4` de antes); `CategoryForm` ahora edita **una**
  categoría o crea una (antes era un selector dentro del diálogo); `StaffPage` lee `staff_directory` en vez de `profiles`.
- Decisión que queda abierta: "última actividad" por empleado no se hizo (haría falta una consulta nueva en la base).

**Para la fase 6 (desde la fase 5)**
- Las pantallas de Administración ya usan solo primitivas y tokens. Siguen con clases sueltas (`text-white`, `rounded-xl
  border border-border`…): `Home`, `Login`, `AcceptInvitation`, `Brand`, `ProtectedRoute` y `OrderPrint` (vista de impresión).
- Revisar en Administración: el selector de fecha (`<input type="date">`) usa el estilo del navegador; los conmutadores de
  disponibilidad de Carta son botones "Marcar agotado", no el interruptor de Caja; el cajón del menú entra bajo 1024 px.
- Estados de pestaña, vacío y error ya salen de `Tabs`, `EmptyState` y `ErrorState`: un cambio ahí se propaga.

**Para la fase 7 (desde la fase 5)**
- Resumen y Salón de Administración se actualizan por sondeo (60 s y 20 s con `useResource`); Carta, Equipo, Ventas y
  Configuración cargan al abrir y tras cada cambio. Realtime puede reemplazar el sondeo del Resumen y de `Floor`
  (`open_orders_board` + `dining_tables`); lo demás no lo necesita.
- Las alertas del Resumen salen de `admin_day_summary`, que no se suscribe: si se quieren avisos en pantalla, el aviso
  debe volver a pedir el resumen.
- Pruebas de punta a punta (D4): flujos de Administración que valdría cubrir: guardar Configuración (hay que ver que se
  conserven las otras claves) y registrar una devolución y verla en Resumen y Ventas.

**Fase 6 (2026-12-10, rama `feature/rediseno-fase-6-visual`)**
- Sin migraciones ni cambios de rutas o permisos. La dirección visual no cambió; se completó y pulió. Se decidió y quedó
  en `docs/DESIGN.md`: sin acento por espacio y sin modo oscuro (el modo oscuro opcional del plan no se hizo).
- Páginas públicas rehechas con `PublicShell` / `PublicPanel` (`src/components/PublicShell.tsx`) y las primitivas: `Home` es
  una portada simple (los tres espacios y el acceso), sin cifras ni clientes; `Login` y `AcceptInvitation` conservan su lógica
  y sus mensajes de error. `ProtectedRoute` usa lo mismo en sus pantallas de espera y de error.
- `Brand` ya no tiene la variante `inverse` (era del panel verde del Login). `OrderPrint` usa `Button`, `Field` y `Notice`;
  su hoja `print.css` no cambió (negro sobre blanco a propósito).
- Cambios aditivos en `components/ui`: primitiva `Switch` (usada en Caja › Agotados, Carta › Productos y Opciones y extras;
  reemplaza los botones "Marcar agotado/a"), tono `warning` en `Notice`, y `placeholder:text-muted` en `fieldClass`.
- Detalles: "1 devuelto" / "N devueltos" en el Resumen; selector de fecha con estilo propio (`index.css`); el error de la
  actividad del Resumen usa `ErrorState`; se quitó `focus:outline-none` de los paneles de pestañas de Carta y Ventas.

**Para la fase 7 (desde la fase 6)**
- Si Realtime agrega avisos en pantalla, usar `Notice` (con `role`) o `PublicPanel`-style sin colores nuevos: los tokens ya
  cubren éxito, error, aviso e información.
- Para las pruebas de punta a punta: la disponibilidad se cambia con `role="switch"` y el nombre accesible
  "<producto> disponible" (ya no hay botones "Marcar agotado"); el Login tiene los campos "Correo electrónico" y
  "Contraseña" y el botón "Ingresar" (antes "Ingresar al panel →").
- Pendiente menor: el selector de fecha muestra el formato del navegador (día-mes-año en Chile, pero depende del idioma
  del equipo); si se quiere uno fijo habría que reemplazar el `input type="date"`.

**Fase 7A (2026-12-11, rama `feature/rediseno-fase-7a-calidad`)**
- Sin migraciones ni cambios en la app. Las pruebas no descubrieron errores de la aplicación.
- Dependencias: `npm audit fix` (sin `--force`) dejó 0 vulnerabilidades. Solo cambió `package-lock.json`, todo dentro del rango
  de `package.json`: `vite` 8.3.1 → 8.4.2, `react-router` y `react-router-dom` 7.18.4 → 7.18.7, `eslint` 10.11 → 10.16,
  `typescript-eslint` 8.71 → 8.75, `rolldown` 1.2.11 → 1.4.0, `zod` 4.6.5 → 4.6.7, `postcss`, `source-map-js`, `minimatch`
  (10 → 11, solo de desarrollo, usado por eslint), `cross-spawn`, `nanoid`, `brace-expansion` y `set-cookie-parser`. Se agregó
  `@playwright/test` como dependencia de desarrollo.
- Pruebas de punta a punta (D4), en `e2e/`, con `npm run test:e2e` (`playwright.config.ts`; un solo worker, porque todas comparten la
  base local). Construyen la app (`vite build --mode e2e`) y la sirven con `vite preview` en el puerto 5199 (no reutilizan el servidor de desarrollo; el CI mostró que cientos de módulos sueltos del servidor de desarrollo se cortan con `ERR_NETWORK_CHANGED` al reiniciar la base) y le pasan la URL y la
  clave de la base local por variables de proceso, que mandan sobre cualquier `.env`.
  - Archivos: `acceso` (cada rol cae en su espacio y no abre los ajenos, selector, último espacio, ingreso fallido), `pedido` (mesero a
    375 px: abrir mesa, productos con y sin opciones, enviar, servir y pedir la cuenta; pedido ajeno en consulta), `cobro` (abrir turno,
    efectivo con vuelto, tarjeta con 10 % y doble clic sin duplicar el pago), `cierre` (cierre con faltante visto en Cierres de caja) y
    `devolucion` (el cajero no devuelve; el admin devuelve y se ve en Ventas, Devoluciones y Resumen).
  - Seguridad: `e2e/support/env.ts` rechaza cualquier URL que no sea `127.0.0.1` o `localhost` (probado en `tests/e2e-guard.test.mjs`),
    y cada prueba corta las peticiones a dominios de Supabase en la nube y falla si las hay.
  - Aislamiento: cada archivo llama a `freshDatabase()` (`supabase db reset`, ~25 s, y espera a que Auth y la API respondan) y no depende
    de otros; dentro de un archivo, los flujos largos van en serie. El estado previo se arma por RPC con `e2e/support/api.ts`.
  - `npm test` no las recoge (son `.spec.ts` en `e2e/`); `tsc -b` sí las revisa (`tsconfig.e2e.json`) y ESLint las lee con globales de Node.
- CI (`.github/workflows/ci.yml`): en PR y push a `develop` y `main`; permisos `contents: read`, sin secretos, con cancelación de
  ejecuciones repetidas. Trabajo `calidad` (`npm ci`, lint, `npm test`, build) y trabajo `e2e` (`supabase start` sin los servicios que la app
  no usa, `db:test`, `test:e2e`; si algo falla sube `playwright-report/` y `test-results/` como artefacto `reporte-playwright`). Las acciones
  van por versión mayor (`@v4`), no por hash.

**Para la fase 7B (desde la 7A)**
- **Realtime sigue activo en el CI**: el `supabase start` del workflow omite `studio, imgproxy, mailpit, vector, logflare, edge-runtime,
  supavisor, postgres-meta, storage-api`, pero no `realtime`. Si la 7B necesita otro de esos servicios, hay que quitarlo de la lista.
- Cada archivo e2e hace `db reset`, que reinicia los contenedores y corta cualquier canal Realtime. Una prueba de 7B que mire tiempos
  debe abrir sus sesiones después del reinicio (`beforeAll` ya espera a Auth y a la API; si hace falta esperar a Realtime, agregarlo en
  `e2e/support/db.ts`).
- Para "dos sesiones" usa `openAs(browser, cuenta, viewport?)` de `e2e/support/test.ts` (otro contexto, con la misma guarda contra la nube).
  Ya hay flujos para armar el estado: `sentOrder`, `requestBill`, `settleCash`, `openShift`, `cancelOpenOrders` en `e2e/support/api.ts`.
- Las pruebas de la 7B que digan "sin Realtime sigue el sondeo" deben cortar el canal en el navegador (por ejemplo, bloqueando
  `**/realtime/**` con `context.route`), no detener contenedores. Las pantallas se refrescan hoy cada 15 a 60 s.
- `e2e/support/api.ts` crea el cliente con un transporte Realtime vacío porque el Node 20 local no trae WebSocket nativo. Si una prueba de
  7B necesita suscribirse desde Node, hay que instalar `ws` o usar Node 22 (el CI ya usa 22).
- El seed trae dos pedidos abiertos (mesa 2 del mesero, mesa T1 del admin): una prueba que cierre turno debe anularlos antes
  (`cancelOpenOrders`) y las que abren mesas usan otras (1 a 6, B1, B2…). Con ellos, Mis mesas del mesero trae 1 pedido.
- Nombres accesibles útiles: mesa libre = botón "Mesa N Disponible"; mesa ocupada = enlace "Mesa N …"; cola = enlace "Cobrar mesa N" (o
  "Revisar mesa N" si no se puede cobrar); avisos de la app salen con `role="status"` (`Notice`) y los errores con `role="alert"`.
- Observación sin corregir: el faltante de caja se muestra como `$-1.000` en el detalle del cierre (así lo entrega `Intl` con es-CL en
  Chromium). Es solo de presentación; si se cambia, ajustar `e2e/cierre.spec.ts` (busca `-1.000`).

**Fase 7B (2026-12-11, rama `feature/rediseno-fase-7b-tiempo-real`)**
- Migración `20261211010000_realtime_orders_tables` (con prueba `test_realtime_orders_tables.sql` y reversión): agrega `order_items` y
  `dining_tables` a `supabase_realtime` (`orders` y `print_jobs` ya estaban). No toca ninguna política. **No está aplicada en producción**,
  igual que `20261209010000_order_bill_requested_at` (fase 4); ver "Aplicar en producción" más abajo.
- Piezas: `src/lib/coalesce.ts` (agrupa ráfagas: 300 ms de calma, máximo 1,5 s), `src/lib/live.ts` (bus de señales `change` y `resync`),
  `src/context/RealtimeProvider.tsx` (un canal por sesión, cerrado al salir) y `useResource(..., { live: true })`. El evento nunca trae
  datos para la pantalla: solo dispara la misma consulta de siempre, en silencio (sin `loading`, sin borrar lo que hay).
  Usan `live`: Mis mesas, Salón (Salón y Administración), Pedido, Cola de cobros, Cobro y Resumen (más su actividad).
- Respaldo: el sondeo de cada pantalla no cambió (15 a 60 s). Se recarga de inmediato (`resync`) al reconectar el canal, al volver la red
  (`online`) y al volver a la pestaña (`visibilitychange`); esto vale para toda pantalla con `refreshMs` o `live`.
- Avisos: `features/orders/notices.ts` (funciones puras: `boardNotices`, `createOwnActions`, `createNoticeList`) y el vigía
  `useBoardNotices(space)`, montado en `CajaLayout` y `SalonLayout`. Lee el tablero por su cuenta (una segunda lectura de
  `open_orders_board` junto a la de la pantalla; las ráfagas se agrupan) y compara con la lectura anterior. La primera carga no avisa;
  un cambio avisa una sola vez (id por cambio); y el equipo que hizo la acción no se avisa: `markOwnAction('sent' | 'bill', orderId)` se
  anota **antes** de llamar a la base (`useOrderActions.send`, `OrderScreen.askForBill`), porque la señal puede llegar antes que la
  respuesta; la marca vale una vez y caduca a los 30 s. "Pedido enviado" = suben las líneas enviadas más servidas de un pedido de una mesa
  que atiende quien mira (`waiter_id`). Presentación en `docs/DESIGN.md` ("Avisos en pantalla").
- Sonido: `lib/chime.ts` (fábrica con dependencias inyectadas, probada) y `lib/appChime.ts` (instancia del navegador). Solo suena en
  Caja, para avisos de cuenta pedida. Apagado por defecto; el interruptor está en la Cola de cobros; se recuerda en `localStorage`
  (`pos:caja-sound`, por equipo). Si el navegador lo bloquea, la Cola lo dice y el primer toque en la pantalla lo desbloquea.
- Desviaciones y observaciones:
  - Dos lecturas del tablero en Caja y Salón (la del vigía y la de la pantalla): se aceptó para no cambiar las pantallas de las fases 3 y 4.
    Si pesa, el siguiente paso es un contexto de tablero compartido por espacio.
  - En el modo de respaldo (sin Realtime) el aviso aparece hasta 15 s después (sondeo del vigía), con otra fase que la de la pantalla.
  - `money.format` dejó de ser un `Intl.NumberFormat` (ahora es un objeto con `format`) para poner el signo delante del símbolo: faltante de
    caja `-$1.000` (antes `$-1.000`). Nadie usaba otro método de `Intl.NumberFormat`.
  - Un DELETE en el propio restaurante no es señal (ver abajo); el cambio de totales que trae un producto pendiente quitado sí lo es.

**Qué recibe cada rol y cada restaurante por Realtime (fase 7B)**
Comprobado con un script contra la base local (clientes de Piloto y del otro restaurante, con y sin filtro) y en `e2e/tiempo-real.spec.ts`.
- Publicadas: `orders`, `order_items`, `dining_tables` y `print_jobs` (esta última desde el esquema base; la app no se suscribe a ella). Ningún otro dato
  (perfiles, pagos, auditoría, catálogo, turnos) viaja por Realtime. La prueba SQL falla si aparece otra tabla o si una de las tres pasa a
  `REPLICA IDENTITY FULL`.
- **INSERT y UPDATE:** Realtime evalúa la RLS de quien escucha (rol `authenticated` con su JWT). Cada quien recibe solo lo que ya podría leer con
  `select`: admin y cajero, todo su restaurante; el mesero, `orders` solo en estado `OPEN` (`orders_read`), sus `order_items` (`items_read` exige poder
  ver el pedido) y todas las mesas (`staff_read`). Otro restaurante no recibe nada (probado con `admin@otro.test`). Una consecuencia: cuando un pedido sale de
  `OPEN` (cobrado o anulado) el mesero no recibe ese UPDATE de `orders`, pero sí el de la mesa que queda disponible, y el sondeo cubre el resto. Las
  tablas no tienen permisos por columna, así que la fila completa que viaja no revela nada que el rol no pudiera leer; igual la app la descarta.
- **DELETE:** Realtime no les aplica RLS (no hay fila que evaluar) y, con `REPLICA IDENTITY DEFAULT`, el mensaje trae solo la clave primaria
  (`{"id": …}`). Sin filtro, **cualquier usuario autenticado, de cualquier restaurante, recibe los DELETE de `order_items` y `dining_tables` de todos**, solo
  con ese UUID (en `orders` no hay DELETE: no tiene permiso para `authenticated`). Se comprobó que `RealtimeProvider` filtra por `tenant_id=eq.<restaurante>` y que, con ese
  filtro, el servicio no entrega ningún DELETE (ni de otros restaurantes ni del propio), así que la app no recibe UUID ajenos. Un cliente hostil sin
  filtro vería UUID sueltos de líneas y mesas borradas, sin restaurante, nombre ni dato alguno, y sin poder leerlos (la RLS los oculta): se
  considera aceptable. Lo que **no** se debe hacer nunca: `REPLICA IDENTITY FULL` en estas tablas (el DELETE llevaría la fila completa a otros restaurantes).
- Quitar un producto pendiente (DELETE de `order_items`) llega igual como señal, porque el trigger `recalculate_order` actualiza `orders`. Borrar una mesa
  (admin) no tiene evento acompañante: las demás pantallas lo ven por el sondeo (hasta 20 s).
- Los canales de `postgres_changes` no usan Realtime Authorization (solo `broadcast` y `presence` privados); el nombre del canal
  (`pos:<restaurante>:<n>`) es elegido por el cliente y no da acceso a nada: manda la RLS de cada suscripción.

**Aplicar en producción (pendiente; solo con confirmación del usuario)**
Orden: primero `20261209010000_order_bill_requested_at` (fase 4), después `20261211010000_realtime_orders_tables` (fase 7B), y recién entonces publicar el
frontend (la 7B depende de `bill_requested_at`; sin la publicación, las pantallas siguen por sondeo).
```
npx supabase migration list --linked          # deben salir pendientes solo esas dos
npx supabase db push --linked --dry-run       # revisar el orden
npx supabase db push --linked                 # las aplica en orden
```
Después: advisors de seguridad de Supabase; en el panel, `Database › Publications › supabase_realtime` debe listar `orders`, `order_items`,
`dining_tables` y `print_jobs`; regenerar `src/lib/database.types.ts` (`npx supabase gen types typescript --linked`; hoy tiene a mano los dos campos de
`bill_requested_at`) y probar con dos sesiones (pedir una cuenta en Salón y ver el aviso en Caja). Reversión, en orden inverso, ejecutando los
archivos de `supabase/rollbacks/` (`20261211010000_…` y luego `20261209010000_…`) en el editor SQL del proyecto. Cuota: es un canal por sesión.

**Qué debe configurar el usuario en GitHub (fase 7A, paso 4)**
- En el repositorio, Settings › Branches (o Rules › Rulesets), una regla para `main` y otra para `develop`:
  - Require a pull request before merging (con al menos 1 aprobación si hay más de una persona; si trabaja solo, sin aprobación).
  - Require status checks to pass before merging, con "Require branches to be up to date". Marcar los dos trabajos del CI:
    **"Lint, pruebas y build"** y **"Base local, pruebas SQL y punta a punta"** (aparecen en la lista después de la primera ejecución).
  - Block force pushes y restrict deletions.
- En Settings › Actions › General: "Workflow permissions" en "Read repository contents" (el workflow ya pide solo lectura) y, para PR
  de gente de fuera, "Require approval for first-time contributors" o más estricto.
- Opcional: activar Dependabot alerts y security updates para que `npm audit` no vuelva a acumular avisos.

**Comandas en Caja y más avisos (después de la fase 7B, rama `feature/comandas-caja`)**
- Pantalla `/caja/comandas`: lee `print_jobs` de las últimas 24 horas (una comanda por envío y destino, solo con lo enviado esa vez),
  imprime desde el navegador y marca como impresa con `mark_print_job_printed` (migración `20261230010000`, admin y cajero). El navegador no
  informa si el diálogo se canceló: queda "Reimprimir". No hay impresión automática sin diálogo.
- `RealtimeProvider` escucha también `print_jobs`.
- Avisos de Caja: mesa abierta, comanda por imprimir y cuenta pedida (`features/orders/notices.ts`); la cuenta no se descarta por avisos nuevos.
- **Aplicar en producción** (con confirmación): `20261230010000_mark_print_job_printed`, después de las dos pendientes y antes de publicar el frontend.

**PWA (después de la fase 7)**
- `vite-plugin-pwa`: manifest, iconos en `public/` y service worker que guarda solo la app y las fuentes, nunca respuestas de Supabase. No hay
  pedidos ni cobros sin conexión.
- `components/AppStatus.tsx`: aviso de sin conexión y de versión nueva; ninguna pestaña se recarga sin que la persona lo pida.
- Las pruebas de punta a punta bloquean el service worker, salvo `e2e/pwa.spec.ts`.
- **Falta publicar con HTTPS**, con `index.html` en todas las rutas, para instalarla en celulares y tablets.

**Ajustes de Caja y Salón (después de la fase 7)**
- Las líneas iguales se muestran sumadas (pedido, cobro y cuenta); las comandas siguen separadas por envío.
- Anular y servir por unidades dividen la línea (`split_from`); `open_orders_board` cuenta unidades, no filas.
- Cargo manual (`order_items.product_id` puede ser null): admin, cajero y el mesero en sus mesas, con comanda opcional.
- La cuenta impresa suma la propina sugerida (10 %) y el cobro parte con ella elegida.
- **Aplicar en producción** (con confirmación), después de las anteriores: `20261231010000`, `20261231020000` y `20261231030000`.
