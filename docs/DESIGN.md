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
- `Field` (rótulo sobre un control, con texto de ayuda) y `Notice` (`success`, `danger`, `info` o `warning`; confirmación, error o aviso de un formulario, con el `role` que corresponde).
- `Switch`: interruptor con el estado escrito al lado. Es el único control de disponibilidad: productos en Caja y en
  Carta, y opciones y extras (`offText="Agotada"`).
- `NoticeStack` (en `src/components`): avisos en pantalla de Caja y Salón (ver "Avisos en pantalla").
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
- **Comandas** (Caja, `/caja/comandas`): una tarjeta por envío y destino, con solo lo enviado esa vez; la más antigua
  primero. El menú lleva un contador ámbar con las que faltan. Caja además avisa "Se abrió la mesa 4" y "Mesa 4: comanda
  por imprimir" (con `Imprimir`), y el sonido opcional suena también con las comandas.
- **Avisos en pantalla** (fase 7B, `components/NoticeStack.tsx`): los emiten Caja ("La mesa 4 pidió la cuenta") y Salón ("Pedido de
  la mesa 2 enviado", solo para quien atiende la mesa). No son un toast flotante: viven en la franja pegada al borde inferior
  (`sticky bottom-0`, la misma de la barra de navegación y de la bandeja de pendientes de Salón), encima de ella, en el flujo de la
  página. Por eso nunca tapan la navegación ni la bandeja, y al llegar al final de la página tampoco tapan nada de la pantalla
  (verificado en 375 y 1280 px); a mitad de la página ocupan el lugar de la barra y se puede seguir desplazando.
  - Aspecto: fila de `rounded-2xl` con borde y `p-2`; cuenta pedida en ámbar (`border-attention bg-warning-soft text-warning`, es
    "pide atención"), pedido enviado en `info-soft`. Texto en una frase corta con negrita, la acción a la derecha (Caja: `Cobrar` en
    `go`, lleva a `/caja/cobro/:orderId`; Salón: `Ver mesa`) y una `X` de 44 px ("Cerrar aviso").
  - Contenedor `role="status"` con nombre "Avisos", siempre en el DOM, para que el lector de pantalla anuncie lo que entra.
  - Desde `md`: hasta 3 avisos apilados, de 24 rem de ancho, a la derecha. En el celular: solo el más nuevo, con la línea "N avisos
    anteriores" encima; al cerrarlo aparece el siguiente.
  - Desaparecen solos a los 12 s o con la `X`. No se animan (sin movimiento). Un cambio avisa una sola vez, aunque se cierre.
  - La primera carga no avisa, y el equipo que hizo la acción no recibe su propio aviso.
- **Sonido de Caja** (fase 7B): `Switch` "Sonido de avisos" (Activado / Apagado) sobre la Cola de cobros, con la línea "Sonido cuando
  piden una cuenta". Viene apagado y se recuerda en el equipo. Si el navegador lo bloquea hasta que la persona toque la pantalla,
  aparece un `Notice warning` bajo el interruptor: "El navegador bloqueó el sonido. Toca la pantalla en cualquier parte para activarlo."
  El tono son dos notas cortas (880 y 1175 Hz, menos de medio segundo) hechas con Web Audio; no hay archivos de audio.
- **Interruptor** (disponibilidad): `Switch`, `role="switch"` con el estado escrito al lado; encendido en tinta,
  agotado en rojo. En Carta, el celular lo pasa a su propia línea sobre las acciones de la fila.
- **Páginas públicas** (`Home`, `Login`, `AcceptInvitation` y la pantalla de acceso de `ProtectedRoute`): `PublicShell`
  (marca arriba y panel centrado sobre `background`) y `PublicPanel` (cabecera de tablero: rótulo y línea de tinta de
  2 px). Una sola columna, sin textos de marketing, cifras ni clientes inventados; la portada solo explica los tres
  espacios y lleva a iniciar sesión.
- **Selector de fecha** (`input type="date"`): `fieldClass` con ancho fijo y cifras tabulares; el icono del calendario
  mide 44 px (`index.css`). El formato (día-mes-año) lo decide el idioma del navegador.
- **Impresión** (`OrderPrint`): la vista previa usa `Button`, `Field` y `Notice`. El ticket de 80 mm
  (`features/printing/print.css`) es la única hoja de estilos con `black` y `white` literales, a propósito: sale negro
  sobre blanco, sin grises ni color, para que se lea en una térmica o en blanco y negro.

## Navegación

| Espacio | Navegación |
|---|---|
| Administración | Menú lateral fijo en escritorio; cajón deslizable en móvil |
| Caja | Menú lateral compacto (barra inferior bajo 768 px), con el pase del turno bajo la cabecera |
| Salón | Barra inferior de 3 pestañas: Mis mesas, Salón, Carta |

La pestaña o ítem activo se marca con tinta (peso y línea), no con ámbar. No se usa una barra superior de tinta
como navegación. Iconos: `lucide-react`.

## Decisiones

- **Sin color de acento por espacio** (2026-12-09): el selector de espacio muestra solo el nombre. El ámbar sigue siendo
  "pide atención o cambió" y no se usa para distinguir espacios.
- **Sin modo oscuro** (2026-12-10): solo tema claro (`color-scheme: light`). Si algún día se pide, empieza por Salón y se
  hace con tokens: no hay colores sueltos que reemplazar.
- **Estilo neutro**: sirve para cualquier restaurante. Lo costero, la marisquería o cualquier motivo de un tipo de
  cocina va en un landing aparte, no en la app.
- Administración (fase 5): las listas son filas de `h-row` dentro de un `Card` (`cardClass` con `overflow-hidden`), sin
  cabecera de columnas; en el celular las acciones pasan a una segunda línea. El gráfico de ventas por hora son barras de
  CSS en tinta, con las horas sin cobros como una línea gris. Ámbar solo en las alertas que piden atención; los avisos
  informativos van en `info`.

## Accesibilidad (revisada en la fase 6)

- **Contraste:** texto y contornos de campos sobre `surface` o `background` cumplen AA; el texto secundario es `muted`
  (también en los `placeholder`). Una tinta de estado siempre va sobre su `-soft` o sobre blanco, nunca sobre otro color.
- **Foco:** contorno de tinta de 3 px, global. No se quita con `outline-none`; los paneles de pestañas (`tabIndex=0`)
  también lo muestran al llegar con el teclado.
- **Objetivos táctiles:** todo control mide al menos 44 px (`min-h-control`), salvo los enlaces dentro de una frase.
- **Estados:** carga con `LoadingState` (`role="status"`), error con `ErrorState` (`role="alert"` y "Reintentar") y vacío
  con `EmptyState`. Un bloque que falla dentro de una pantalla (por ejemplo la actividad del Resumen) usa `ErrorState`.
- **Sin color como único dato:** cada estado lleva texto (insignias con marca y rótulo, interruptor con "Disponible" o
  "Agotado").
- **Colores:** no hay clases ni valores de color fuera de los tokens en `src/` (revisado con búsqueda de `text-white`,
  paletas de Tailwind, hexadecimales y `rgb()`); la única excepción es el ticket impreso.
