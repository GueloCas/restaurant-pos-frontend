# Validación de la base de restaurant-pos

Revisión: 18 de octubre de 2026 (America/Santiago).
Alcance: consultas de lectura en Supabase, revisión del frontend y verificaciones locales. No se modificaron datos, políticas ni configuración remota.

## Resultado

La base permite continuar con el diseño y las consultas del frontend. Antes de habilitar escrituras operativas y acceso a varios empleados, deben corregirse los permisos por rol y la edición de perfiles. La revisión de políticas es estática; no sustituye pruebas con usuarios de distintos roles y restaurantes.

## Verificaciones

- El host configurado en el frontend coincide con el proyecto restaurant-pos consultado mediante el conector.
- La variable de clave pública está presente. No se copió su contenido a este documento.
- TypeScript y compilación de producción: correctos.
- ESLint: correcto.
- El usuario confirmó inicio de sesión, persistencia al recargar /dashboard y cierre de sesión con una cuenta real.
- No se probaron todavía cuentas WAITER/CASHIER ni aislamiento entre dos restaurantes.

Conteos exactos consultados: 1 usuario de Auth, 1 perfil, 1 restaurante, 8 mesas, 6 productos y 0 pedidos. Los conteos aproximados de list_tables indicaban cero, por lo que no se usaron para determinar si había datos.

## Modelo confirmado

Las 13 tablas públicas tienen RLS habilitado:

| Área | Tablas y relaciones |
| --- | --- |
| Restaurante y usuarios | tenants → profiles; profiles.id referencia auth.users.id. Cada perfil pertenece a un restaurante. |
| Salón | tenants → dining_tables. Número de mesa único por restaurante. |
| Catálogo | tenants → categories → products. |
| Personalizaciones | modifier_groups → modifiers; product_modifier_groups vincula productos con grupos. |
| Servicio | orders referencia restaurante, mesa y mesero; order_items referencia pedido y producto. |
| Extras del pedido | order_item_modifiers referencia una línea del pedido y un modificador; conserva nombre y precio extra. |
| Cobros | payments referencia pedido y restaurante. |
| Impresión | print_jobs contiene destino, payload y estado, vinculado al restaurante. |

Roles de perfiles: ADMIN, WAITER, CASHIER. Coinciden con el tipo local.

Estados existentes:
- Mesas: AVAILABLE, OCCUPIED, BILL_REQUESTED.
- Pedidos: OPEN, CLOSED, CANCELLED.
- Líneas: PENDING, SENT, SERVED.
- Pagos: COMPLETED, REFUNDED; medios CASH, DEBIT, CREDIT, TRANSFER.
- Impresión: PENDING, PRINTED, ERROR; destinos KITCHEN, BAR, RECEIPT.

No se encontraron tablas de turnos/aperturas/cierres de caja ni estados de cocina como PREPARING/READY. El frontend debe ajustarse al modelo actual o acordar antes una ampliación.

## Hallazgos prioritarios

### 1. Políticas sin separación de funciones

Doce tablas, incluida profiles, tienen una política ALL basada en tenant_id = get_auth_tenant_id(). Esta condición restringe filas al restaurante del usuario pero no distingue su rol. Los permisos de tabla permiten INSERT, UPDATE y DELETE a authenticated.

Consecuencia inferida de políticas y permisos: un empleado puede editar su propio rol o perfiles del mismo restaurante, además de catálogo, pagos y pedidos. Ocultar botones en React no impide esas operaciones.

Corrección recomendada: definir una matriz de permisos y políticas por operación; restringir la administración de perfiles, tenant_id y role a un proceso autorizado. Probar casos permitidos y denegados con usuarios de cada rol. No se ejecutaron escrituras para demostrar el cambio de rol.

### 2. Función de aislamiento por restaurante

get_auth_tenant_id() es SECURITY DEFINER, consulta profiles para auth.uid() y no tiene search_path fijo. El asesor de Supabase indica que anon y authenticated pueden ejecutarla.

Recomendación: fijar search_path, calificar referencias de esquema y revisar exposición y permisos de ejecución. No cambiarla simplemente a SECURITY INVOKER: se utiliza en la política de profiles y debe evitarse introducir recursión de RLS.

Referencias:
- https://supabase.com/docs/guides/database/database-linter?lint=0011_function_search_path_mutable
- https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable
- https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable

### 3. Integridad entre restaurantes y pedidos

Las relaciones observadas referencian IDs individuales. No se encontraron claves foráneas compuestas que aseguren que los registros relacionados pertenezcan al mismo tenant. Las políticas solo comprueban el tenant_id de la fila local.

Recomendación: validar de forma autoritativa la pertenencia de mesa, mesero, producto, pedido y modificadores al mismo restaurante antes de habilitar las escrituras.

No hay un índice único parcial que impida dos pedidos OPEN sobre una mesa. No se encontraron triggers de aplicación ni funciones de negocio aparte de get_auth_tenant_id(). No se observaron automatizaciones para totales, cobros o cambios de estado. Antes de pedidos/caja, definir operaciones transaccionales que eviten duplicados y mantengan estos datos coherentes.

### 4. Privilegios generales

anon y authenticated tienen SELECT, INSERT, UPDATE, DELETE, REFERENCES, TRIGGER y TRUNCATE sobre las 13 tablas. RLS sigue aplicándose al acceso a filas, pero no sustituye la revisión de privilegios como TRUNCATE. Esto no significa que PostgREST exponga una operación TRUNCATE directamente.

Recomendación: reducir los privilegios a los necesarios y comprobar el acceso real a través de la API.

### 5. Configuración de contraseñas

El asesor informa que la protección contra contraseñas filtradas está deshabilitada. Revisar su activación según disponibilidad del plan.
https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection

## Frontend: ajustes antes de nuevos módulos

- AuthProvider termina loading antes de completar la consulta del perfil.
- No comunica errores de carga del perfil ni captura rechazos en la recuperación inicial de sesión.
- Debe ignorar respuestas antiguas del perfil después de cambiar de usuario, cerrar sesión o desmontarse.
- Las rutas protegidas comprueban sesión; las rutas operativas necesitarán además perfil válido y permisos adecuados.
- El cierre de sesión ya verifica errores y la interfaz los comunica.
- .env está rastreado por Git y .gitignore no lo excluye. Agregar reglas y un .env.example sin valores reales; retirar .env del índice conservando el archivo local. Una clave publishable está diseñada para el navegador: su presencia no equivale por sí sola a una filtración de credenciales privilegiadas. Si hubo secretos reales en commits, tratarlos por separado.

## Orden recomendado

1. Acordar matriz de permisos y corregir políticas/perfiles y función de tenant.
2. Robustecer carga de sesión/perfil y estados de error del frontend.
3. Corregir el seguimiento de variables de entorno en Git.
4. Probar aislamiento y permisos con cuentas de distintos roles y dos restaurantes, sin usar registros productivos.
5. Continuar con layout compartido y catálogo de consulta; diseñar la operación transaccional antes de guardar pedidos.

No se considera validada la autorización por rol ni el aislamiento entre restaurantes con usuarios reales. Las consultas administrativas del conector no prueban por sí solas el comportamiento bajo RLS de un usuario de la aplicación.
