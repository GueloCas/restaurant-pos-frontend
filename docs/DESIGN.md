# Diseño: "Tablero de salidas"

Sistema visual de la app de gestión (Salón, Caja y Administración). Los valores viven en `src/index.css` y las
primitivas en `src/components/ui`; si este documento y el código no coinciden, manda el código y se corrige aquí.

## Idea

Cada lista de trabajo es un tablero de salidas: ordenada por urgencia, con columnas fijas y cifras tabulares. Lo
que cambia queda encendido hasta que alguien lo abre. No se usa una cuadrícula de tarjetas iguales con insignias
pequeñas. El estilo es neutro: sirve para cualquier restaurante, sin motivos de un tipo de cocina. Solo tema claro.

## Color

| Token (utilidad) | Valor | Uso |
|---|---|---|
| `foreground` | `#1c1a17` | Texto (tinta cálida casi negra) |
| `muted` | `#5c5852` | Texto secundario y rótulos |
| `background` | `#e3e3e0` | Fondo de la app (gris piedra cálido) |
| `surface` | `#ffffff` | Tableros, tarjetas, diálogos |
| `border` / `border-soft` | `#d6d3cd` / `#e9e7e3` | Contorno de paneles / separador de filas |
| `field` | `#85807a` | Contorno de campos (contraste ≥ 3:1) |
| `primary` (+ `-hover`, `-active`, `-soft`, `-foreground`) | tinta | Acción general, enlaces, selección |
| `attention` | `#f2a900` | Ámbar pleno: marcas y "Nuevo" |
| `warning` / `warning-soft` | `#6f4b00` / `#fdf0c8` | Texto y fondo de lo que pide atención |
| `go` (+ `-hover`, `-soft`, `-foreground`) | `#2f6f4e` | Cobrar; en servicio |
| `success` / `success-soft` | igual que `go` | Confirmaciones |
| `danger` / `danger-soft` | `#a3321f` / `#f7e2dd` | No se puede cobrar, errores, destructivo |
| `info` / `info-soft` | `#1f5673` / `#e2edf3` | Enviado a cocina o barra, notas |

No uses colores sueltos (`red-500`, hexadecimales): si falta uno, agrégalo como token.

### Ámbar

Significa **"pide atención o cambió"** y nada más: cuenta solicitada, productos sin enviar hace rato (aviso),
turno con diferencia, una fila que cambió. No sirve para decorar, para marcar la pestaña activa, para el foco ni
para el color de un espacio.

Lo que cambia **queda en ámbar hasta que se abre** (no se apaga con un temporizador). La fila se mueve a su nueva
posición sin desaparecer y reaparecer; con `prefers-reduced-motion`, solo cambia de color. Funciona en Salón y en
Caja (`features/orders/seen.ts`).

### Verde

El **relleno verde es solo para cobrar** (`Button variant="go"`: "Cobrar", "Confirmar pago"). Como tinta marca
"en servicio" y confirmaciones. Las demás acciones principales van en tinta (`variant="primary"`).

## Estados

Una tinta por estado, siempre con texto (nunca solo color).

| Estado | Token de tinta | `Badge tone` | Fila o tarjeta |
|---|---|---|---|
| Mesa disponible | `state-free` | `neutral` | `surface` |
| En servicio (`OCCUPIED`) | `state-service` | `success` | `surface` |
| Cuenta solicitada (`BILL_REQUESTED`) | `state-bill` | `warning` | `warning-soft`, arriba del tablero |
| No se puede cobrar (sin productos, por enviar) | `state-blocked` | `danger` | `surface` |
| Ítem pendiente (`PENDING`) | `state-blocked` | `danger` | |
| Ítem enviado (`SENT`) | `state-sent` | `info` | |
| Ítem servido (`SERVED`), pedido cerrado | `state-served` | `neutral` | |
| Cambió y nadie lo abrió | `attention` | `attention` ("Nuevo") | |

## Tipografía

Se cargan desde Google Fonts en `index.html`.

- **Barlow** (`font-sans`, 400/500/600/700): texto e interfaz. Es una grotesca de formas abiertas inspirada en la
  señalética pública; se lee bien en tamaños chicos y con luz mala, y calza con la idea de tablero.
- **Barlow Semi Condensed** (`font-num`, 500/600/700): número de mesa, totales, espera, valores del pase. Es de
  la misma familia, así que no compite con el texto, y al ser más angosta permite cifras grandes en columnas
  fijas. Siempre con `tabular-nums` (o `figureClass`, que ya trae ambas).

### Escala

| Utilidad | Tamaño | Uso |
|---|---|---|
| `text-label` (o `labelClass`) | 12 px, 600, espaciado 0,08em, en mayúsculas | Cabeceras de columna, rótulos del pase |
| `text-xs` | 12 px | Insignias, datos auxiliares |
| `text-sm` | 14 px | Texto secundario |
| `text-base` | 16 px | Texto, campos (evita el zoom de iOS) |
| `text-lg` | 18 px | Subtítulos, celdas destacadas |
| `text-figure` | 24 px | Valores del pase e indicadores |
| `text-title` | 28 px | `h1` de la pantalla |
| `text-figure-lg` | 30 px | Número de mesa y total de una fila |

Sobre un título no va ningún antetítulo: el contexto va en la línea de abajo (así lo hace `PageHeader`).

## Espaciado, forma y densidad

Base de 4 px (escala de Tailwind). Junto dentro de un grupo (4–8 px), separado entre grupos (12–24 px). Esquinas
de 6 px en controles (`rounded-lg`, `rounded-xl`) y 8 px en paneles (`rounded-2xl`). Sin sombras, salvo en
diálogos.

La densidad cambia con `data-space` en el contenedor del layout. Usa las utilidades, no valores fijos:

| Utilidad | Salón (`salon`) | Caja (`caja`, y por defecto) | Administración (`admin`) |
|---|---|---|---|
| `min-h-control` | 52 px | 44 px | 44 px |
| `min-h-control-lg` | 56 px | 48 px | 48 px |
| `min-h-row` / `h-row` | 76 px | 68 px | 48 px |
| `p-pad` | 16 px | 20 px | 16 px |
| `gap-stack` / `mb-stack` | 12 px | 20 px | 16 px |

Salón tiene objetivos grandes; Administración gana densidad con filas y márgenes, no achicando controles (nada
baja de 44 px).

## Primitivas (`src/components/ui`)

- `Button`: `primary` (tinta), `secondary` (contorno de tinta), `soft`, `ghost` (subrayado), `danger` y `go`
  (solo cobrar). Tamaños `md` y `lg`.
- `Badge`: marca cuadrada y texto en mayúsculas; tonos de la tabla de estados.
- `Card`, `StatTile` (rótulo sobre cifra), `PageHeader`, `Tabs`, `LoadingState`, `ErrorState`, `EmptyState`.
- `Field` (rótulo sobre un control, con texto de ayuda) y `Notice` (confirmación o error de un formulario, con el `role` que corresponde).
- `Chips`: filtro de una opción en una fila que se desliza (zonas, categorías, "Mías / Todas"); con `wrap` salta de
  línea (propina y medio de pago).
- `Modal` (en `src/components`): con `sheet` es una hoja inferior para el celular.
- Clases: `buttonClass`, `cardClass`, `fieldClass`, `labelClass`, `figureClass`, `toneClass`.

Foco visible: contorno de tinta de 3 px (global). Sobre un fondo de tinta, cambia el contorno a blanco.

## Patrones

- **Tablero:** `surface` con borde; cabecera con `labelClass` y línea inferior de tinta de 2 px; filas de
  `h-row` separadas por `border-soft`; mesa y total en `figureClass text-figure-lg`; total y acción a la derecha;
  grupos ("Cuenta solicitada · 3") como filas sobre `background`. En el celular las filas pasan a tarjetas
  apiladas **en el mismo orden**.
- **Pase del turno:** franja `surface` a todo el ancho con segmentos separados por línea punteada de 2 px
  (`border-r-2 border-dotted border-border`); en cada uno, `labelClass` arriba y `figureClass text-figure` abajo.
  Los botones del turno van al final. En Caja va bajo la cabecera (`workspaces/caja/ShiftPass.tsx`); fijo arriba
  desde 768 px, y en el celular los segmentos van en tres columnas con los botones debajo.
- **Interruptor** (Agotados): `role="switch"` con el estado escrito al lado; encendido en tinta, agotado en rojo.

## Navegación

| Espacio | Navegación |
|---|---|
| Administración | Menú lateral fijo en escritorio; cajón deslizable en móvil |
| Caja | Menú lateral compacto (barra inferior bajo 768 px), con el pase del turno bajo la cabecera |
| Salón | Barra inferior de 3 pestañas: Mis mesas, Salón, Carta |

La pestaña o ítem activo se marca con tinta (peso y línea), no con ámbar. No se usa una barra superior de tinta
como navegación. Iconos: `lucide-react`.

## Pendiente

- Salón, Caja y Administración ya están sobre las primitivas. Quedan con clases propias la vista de impresión
  (`OrderPrint`) y las páginas públicas.
- Páginas públicas (`Home`, `Login`, `AcceptInvitation`): fase 6.
- Sin decidir: modo oscuro para Salón (fase 6).
- Decidido (2026-12-09): el selector de espacio no tiene color de acento; muestra solo el nombre.
- Administración (fase 5): las listas son filas de `h-row` dentro de un `Card` (`cardClass` con `overflow-hidden`), sin
  cabecera de columnas; en el celular las acciones pasan a una segunda línea. El gráfico de ventas por hora son barras de
  CSS en tinta, con las horas sin cobros como una línea gris. Ámbar solo en las alertas que piden atención; los avisos
  informativos van en `info`.

