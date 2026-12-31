import { accounts } from './support/env.ts';
import { addAndRemovePendingItem, asUser, cancelOpenOrders, createAndDeleteTable, openShift, requestBill, sentOrder } from './support/api.ts';
import { blockRealtime, trackRealtime } from './support/realtime.ts';
import { expect, freshDatabase, openAs, test } from './support/test.ts';

freshDatabase();
// Cada prueba usa mesas distintas; las que miran tiempos abren sus sesiones después de reiniciar la base.
test.describe.configure({ mode: 'serial' });

const phone = { width: 375, height: 812 };
const desktop = { width: 1280, height: 800 };
const notice = (page: import('@playwright/test').Page, text: string) => page.getByRole('status', { name: 'Avisos' }).filter({ hasText: text });
const answersBoard = (page: import('@playwright/test').Page) => page.waitForResponse(response => response.url().includes('/rpc/open_orders_board') && response.ok());

test.beforeAll(async () => {
  // El cajero necesita un turno abierto para ver la cola y cobrar.
  await openShift(await asUser('cajero'), 20000);
});

test('pedir la cuenta en Salón aparece en la Cola de cobros en menos de 3 segundos, con su aviso', async ({ browser }) => {
  const waiterOrder = await sentOrder(await asUser('mesero'), '4', [{ product: 'Papas con Carne Mechada' }, { product: 'Jugo Natural' }]);

  const cashierLog: ReturnType<typeof trackRealtime>[] = [];
  const cashier = await openAs(browser, 'cajero', desktop, page => { cashierLog.push(trackRealtime(page)); });
  const waiter = await openAs(browser, 'mesero', phone);
  try {
    await cashier.page.goto('/caja');
    await expect(cashier.page.getByRole('heading', { level: 1, name: 'Cola de cobros' })).toBeVisible();
    await expect(cashier.page.getByRole('link', { name: 'Cobrar mesa 4' })).toBeVisible();
    await expect(cashier.page.getByRole('heading', { name: /^Cuenta solicitada/ })).toHaveCount(0);
    // El canal ya confirmó la suscripción: lo que sigue depende del tiempo real, no del sondeo (15 s).
    await expect.poll(() => cashierLog[0].subscribed, { timeout: 15_000 }).toBeGreaterThan(0);

    await waiter.page.goto('/salon/mesas');
    await waiter.page.getByRole('link', { name: /^Mesa 4/ }).click();
    const askForBill = waiter.page.getByRole('button', { name: 'Solicitar cuenta' });
    await expect(askForBill).toBeEnabled();
    await askForBill.click();

    // Menos de 3 segundos desde el clic: el aviso y la fila en "Cuenta solicitada".
    await expect(notice(cashier.page, 'La mesa 4 pidió la cuenta')).toBeVisible({ timeout: 3000 });
    await expect(cashier.page.getByRole('heading', { name: 'Cuenta solicitada · 1' })).toBeVisible({ timeout: 3000 });
    // El aviso lleva directo a cobrar.
    await expect(notice(cashier.page, 'La mesa 4 pidió la cuenta').getByRole('link', { name: /^Cobrar/ })).toHaveAttribute('href', `/caja/cobro/${waiterOrder}`);
    // Quien pidió la cuenta no recibe aviso en su propio equipo.
    await expect(notice(waiter.page, 'pidió la cuenta')).toHaveCount(0);
    expect(cashier.blocked).toEqual([]);
  } finally { await cashier.context.close(); await waiter.context.close(); }
});

test('Salón avisa "Pedido de la mesa 2 enviado" a quien atiende la mesa, pero no al equipo que lo envió', async ({ browser }) => {
  // La mesa 2 es del mesero (seed). Un segundo equipo del mismo mesero recibe el aviso; el que envía, no.
  const sender = await openAs(browser, 'mesero', phone);
  const otherLog: ReturnType<typeof trackRealtime>[] = [];
  const other = await openAs(browser, 'mesero', phone, page => { otherLog.push(trackRealtime(page)); });
  const stranger = await openAs(browser, 'cajero', phone);
  try {
    await other.page.goto('/salon');
    await expect(other.page.getByRole('link', { name: /^Mesa 2/ })).toBeVisible();
    // El canal ya está suscrito: el aviso que sigue viene del tiempo real, no del sondeo (20 s).
    await expect.poll(() => otherLog[0].subscribed, { timeout: 15_000 }).toBeGreaterThan(0);
    await stranger.page.goto('/salon');
    await expect(stranger.page.getByRole('heading', { level: 1, name: 'Mis mesas' })).toBeVisible();

    await sender.page.goto('/salon');
    await sender.page.getByRole('link', { name: /^Mesa 2/ }).click();
    await sender.page.getByRole('button', { name: 'Enviar a cocina/barra' }).click();
    await expect(sender.page.getByRole('region', { name: 'Enviados' })).toBeVisible();

    await expect(notice(other.page, 'Pedido de la mesa 2 enviado')).toBeVisible({ timeout: 3000 });
    await expect(notice(other.page, 'Pedido de la mesa 2 enviado').getByRole('link', { name: 'Ver mesa' })).toBeVisible();
    // Ni el equipo que envió ni alguien que no atiende esa mesa reciben el aviso.
    await expect(notice(sender.page, 'enviado')).toHaveCount(0);
    await expect(notice(stranger.page, 'enviado')).toHaveCount(0);
    // Un aviso se cierra con su botón y no vuelve por el mismo cambio.
    await notice(other.page, 'Pedido de la mesa 2 enviado').getByRole('button', { name: 'Cerrar aviso' }).click();
    await expect(notice(other.page, 'enviado')).toHaveCount(0);
    await other.page.reload();
    await expect(other.page.getByRole('heading', { level: 1, name: 'Mis mesas' })).toBeVisible();
    await expect(notice(other.page, 'enviado')).toHaveCount(0);
  } finally { await sender.context.close(); await other.context.close(); await stranger.context.close(); }
});

test('con Realtime cortado en el navegador, la pantalla se actualiza igual por sondeo', async ({ browser }) => {
  const waiterClient = await asUser('mesero');
  const orderId = await sentOrder(waiterClient, '5', [{ product: 'Pescado del Día' }]);
  const log: ReturnType<typeof trackRealtime>[] = [];
  let cut: Awaited<ReturnType<typeof blockRealtime>> | null = null;
  const cashier = await openAs(browser, 'cajero', desktop, async (page, context) => { log.push(trackRealtime(page)); cut = await blockRealtime(context); });
  try {
    await cashier.page.goto('/caja');
    await expect(cashier.page.getByRole('link', { name: 'Cobrar mesa 5' })).toBeVisible();
    // El corte es real: la app lo intentó, todos los intentos se cerraron y ningún mensaje del servidor llegó nunca.
    await expect.poll(() => cut!.sockets, { message: 'la app debería intentar conectar el WebSocket' }).toBeGreaterThan(0);
    expect(log[0].answered, 'ningún WebSocket debió llegar al servidor').toBe(0);
    expect(log[0].subscribed).toBe(0);
    expect(log[0].changes).toEqual([]);
    expect(log[0].received).toBe(0);

    // Cambia el estado desde otro equipo: la cola lo muestra por sondeo (cada 15 s), con su aviso.
    await requestBill(waiterClient, orderId);
    await expect(cashier.page.getByRole('heading', { name: 'Cuenta solicitada · 1' })).toBeVisible({ timeout: 35_000 });
    // El vigía de avisos tiene su propio sondeo (15 s), con otra fase que el de la cola.
    await expect(notice(cashier.page, 'La mesa 5 pidió la cuenta')).toBeVisible({ timeout: 20_000 });
    // Sigue sin haber canal.
    expect(log[0].answered).toBe(0);
    expect(log[0].changes).toEqual([]);
  } finally { await cashier.context.close(); }
});

test('una recarga no borra lo que se escribe ni cierra un diálogo abierto', async ({ browser }) => {
  const waiterClient = await asUser('mesero');
  const orderId = await sentOrder(waiterClient, '6', [{ product: 'Papas con Carne Mechada' }]);
  await requestBill(waiterClient, orderId);
  const retentionLog: ReturnType<typeof trackRealtime>[] = [];
  const cashier = await openAs(browser, 'cajero', desktop, page => { retentionLog.push(trackRealtime(page)); });
  try {
    await cashier.page.goto(`/caja/cobro/${orderId}`);
    await expect(cashier.page.getByRole('heading', { level: 1, name: 'Cobrar mesa 6' })).toBeVisible();
    await expect.poll(() => retentionLog[0].subscribed, { timeout: 15_000 }).toBeGreaterThan(0);
    const payment = cashier.page.getByRole('form', { name: 'Registrar el pago' });
    const received = payment.getByLabel('Efectivo recibido (CLP)');
    await received.fill('12345');

    // 1) Un cambio de otra sesión (otra mesa) llega en vivo y recarga la pantalla sin tocar lo escrito.
    const reloaded = answersBoard(cashier.page);
    await sentOrder(await asUser('admin'), 'B1', [{ product: 'Jugo Natural' }]);
    await reloaded;
    await expect(received).toHaveValue('12345');

    // 2) Volver a la pestaña recarga de inmediato y tampoco borra lo escrito.
    const comeBack = answersBoard(cashier.page);
    await cashier.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await comeBack;
    await expect(received).toHaveValue('12345');
    await expect(cashier.page.getByRole('heading', { level: 1, name: 'Cobrar mesa 6' })).toBeVisible();

    // 3) Con un diálogo abierto y un motivo a medio escribir, otra recarga no lo cierra ni lo vacía.
    await cashier.page.getByRole('button', { name: 'Anular pedido' }).click();
    const dialog = cashier.page.getByRole('dialog', { name: /^Anular pedido/ });
    await dialog.getByLabel('Motivo de la anulación').fill('Motivo a medio escr');
    const again = answersBoard(cashier.page);
    await sentOrder(await asUser('admin'), 'B2', [{ product: 'Jugo Natural' }]);
    await again;
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel('Motivo de la anulación')).toHaveValue('Motivo a medio escr');
    await dialog.getByRole('button', { name: 'Volver' }).click();
    await expect(dialog).toBeHidden();
  } finally { await cashier.context.close(); }
});

test('en Salón, una recarga en vivo no cierra la hoja de opciones ni borra la nota', async ({ browser }) => {
  const log: ReturnType<typeof trackRealtime>[] = [];
  const waiter = await openAs(browser, 'mesero', phone, page => { log.push(trackRealtime(page)); });
  try {
    await waiter.page.goto('/salon/mesas?estado=libres');
    await expect.poll(() => log[0].subscribed, { timeout: 15_000 }).toBeGreaterThan(0);
    await waiter.page.getByRole('button', { name: /^Mesa 3\s*Disponible/ }).click();
    await waiter.page.getByRole('dialog', { name: 'Abrir pedido en mesa 3' }).getByRole('button', { name: 'Abrir pedido' }).click();
    await expect(waiter.page.getByRole('heading', { level: 1, name: 'Mesa 3' })).toBeVisible();
    await waiter.page.getByRole('button', { name: /^Hamburguesa Doble Queso/ }).click();
    const sheet = waiter.page.getByRole('dialog', { name: 'Hamburguesa Doble Queso' });
    await sheet.getByRole('radio', { name: 'A punto' }).check();
    await sheet.getByLabel(/^Nota/).fill('sin sal');

    const reloaded = waiter.page.waitForResponse(response => response.url().includes('/rpc/open_orders_board') && response.ok());
    await sentOrder(await asUser('admin'), 'T2', [{ product: 'Jugo Natural' }]);
    await reloaded;
    await expect(sheet).toBeVisible();
    await expect(sheet.getByLabel(/^Nota/)).toHaveValue('sin sal');
    await expect(sheet.getByRole('radio', { name: 'A punto' })).toBeChecked();
  } finally { await waiter.context.close(); }
});

test('el otro restaurante no recibe datos ni avisos del Restaurante Piloto', async ({ browser }) => {
  await cancelOpenOrders(await asUser('admin'));
  const otherLog: ReturnType<typeof trackRealtime>[] = [];
  const pilotLog: ReturnType<typeof trackRealtime>[] = [];
  // Un administrador del otro restaurante trabajando en Caja (donde salen los avisos) y en su Resumen.
  const stranger = await openAs(browser, 'otro', desktop, page => { otherLog.push(trackRealtime(page)); });
  const cashier = await openAs(browser, 'cajero', desktop, page => { pilotLog.push(trackRealtime(page)); });
  try {
    await stranger.page.goto('/caja');
    await expect(stranger.page.getByRole('heading', { level: 1 })).toBeVisible();
    await cashier.page.goto('/caja');
    await expect(cashier.page.getByRole('heading', { level: 1, name: 'Cola de cobros' })).toBeVisible();
    await expect.poll(() => Math.min(otherLog[0].subscribed, pilotLog[0].subscribed), { timeout: 15_000 }).toBeGreaterThan(0);

    // Actividad en el Piloto: abrir, agregar, enviar, pedir la cuenta, y anular otro pedido (un UPDATE y, con la mesa, cambios de estado).
    const waiter = await asUser('mesero');
    const orderId = await sentOrder(waiter, 'T3', [{ product: 'Jugo Natural' }]);
    await requestBill(waiter, orderId);
    const admin = await asUser('admin');
    // Los DELETE no pasan por RLS en Realtime y llegan solo con la clave primaria: la suscripción filtra por restaurante y,
    // con ese filtro, el servicio no entrega DELETE de nadie (tampoco del propio restaurante). Ver docs/plan-rediseno-por-rol.md (Fase 7B, "Qué recibe cada rol").
    await addAndRemovePendingItem(waiter, orderId, 'Papas con Carne Mechada');
    const { data: profile } = await admin.from('profiles').select('tenant_id').eq('id', (await admin.auth.getUser()).data.user!.id).single();
    await createAndDeleteTable(admin, profile!.tenant_id as string, 'ZZ');

    // El Piloto sí recibe sus cambios, con su aviso (así se sabe que la medición funciona)...
    await expect(notice(cashier.page, 'La mesa T3 pidió la cuenta')).toBeVisible({ timeout: 3000 });
    // Los cambios llegan en orden: con el de la mesa creada ya llegaron también el de quitar el producto y el de borrar la mesa.
    await expect.poll(() => pilotLog[0].changes.filter(change => change.table === 'dining_tables' && change.type === 'INSERT').length).toBeGreaterThan(0);
    expect(pilotLog[0].changes.some(change => change.table === 'orders')).toBe(true);
    expect(pilotLog[0].changes.map(change => change.type)).not.toContain('DELETE');
    // ...y el otro restaurante no recibe ni un evento ni un aviso.
    expect(otherLog[0].changes).toEqual([]);
    await expect(notice(stranger.page, 'pidió la cuenta')).toHaveCount(0);
    await expect(stranger.page.getByRole('main')).not.toContainText('Mesa T3');
    await expect(stranger.page.getByRole('main')).not.toContainText('Mateo Mesero');
    expect(stranger.blocked).toEqual([]);
  } finally { await stranger.context.close(); await cashier.context.close(); }
});

test('un solo canal por sesión: no se duplica al cambiar de espacio y se cierra al salir', async ({ browser }) => {
  const log: ReturnType<typeof trackRealtime>[] = [];
  const admin = await openAs(browser, 'admin', desktop, page => { log.push(trackRealtime(page)); });
  const page = admin.page;
  const goTo = async (space: 'Administración' | 'Salón' | 'Caja') => {
    await page.getByRole('button', { name: /^Cambiar de espacio/ }).click();
    await page.getByRole('navigation', { name: 'Espacios de trabajo' }).getByRole('link', { name: space }).click();
  };
  try {
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect.poll(() => log[0].joins.length, { timeout: 15_000 }).toBe(1);
    await expect.poll(() => log[0].subscribed, { timeout: 15_000 }).toBeGreaterThan(0);

    // Cambiar de espacio y de pantalla (sin recargar la página) no abre canales nuevos ni cierra el de la sesión.
    await goTo('Salón'); await expect(page).toHaveURL(/\/salon$/);
    await goTo('Caja'); await expect(page).toHaveURL(/\/caja$/);
    await page.getByRole('navigation', { name: 'Navegación principal' }).getByRole('link', { name: 'Turno' }).first().click();
    await expect(page).toHaveURL(/\/caja\/turno$/);
    await goTo('Administración'); await expect(page).toHaveURL(/\/admin$/);
    await goTo('Salón'); await expect(page).toHaveURL(/\/salon$/);
    expect(log[0].joins).toHaveLength(1);
    expect(log[0].leaves).toHaveLength(0);
    expect(log[0].sockets).toBe(1);

    // Al cerrar la sesión, el canal se cierra (sale por el mismo tema por el que entró).
    await page.getByRole('button', { name: `Cuenta de ${accounts.admin.name}` }).click();
    await page.getByRole('button', { name: 'Cerrar sesión' }).click();
    await expect(page).toHaveURL(/\/($|login)/);
    await expect.poll(() => log[0].leaves, { timeout: 10_000 }).toEqual(log[0].joins);
  } finally { await admin.context.close(); }
});

test('el sonido de Caja viene apagado, se activa con un botón, se recuerda y avisa si el navegador lo bloquea', async ({ browser }) => {
  await cancelOpenOrders(await asUser('admin'));
  const waiterClient = await asUser('mesero');
  const bill = async (table: string) => requestBill(waiterClient, await sentOrder(waiterClient, table, [{ product: 'Jugo Natural' }]));
  // Audio de mentira: queda "suspendido" hasta que el navegador lo permita (la prueba lo decide con localStorage).
  const fakeAudio = () => {
    const tones: number[] = [];
    (window as unknown as { __tones: number[] }).__tones = tones;
    const allowed = () => localStorage.getItem('test:audio-allowed') === '1';
    class FakeAudio {
      state = allowed() ? 'running' : 'suspended';
      currentTime = 0; destination = {};
      resume() { if (allowed()) this.state = 'running'; return Promise.resolve(); }
      createGain() { return { gain: { setValueAtTime() {}, linearRampToValueAtTime() {} }, connect() {} }; }
      createOscillator() { return { type: '', frequency: { value: 0 }, connect() {}, start() { tones.push(1); }, stop() {} }; }
    }
    (window as unknown as { AudioContext: unknown }).AudioContext = FakeAudio;
  };
  const cashier = await openAs(browser, 'cajero', desktop, async (_page, context) => { await context.addInitScript(fakeAudio); });
  const page = cashier.page;
  const tones = () => page.evaluate(() => (window as unknown as { __tones: number[] }).__tones.length);
  const sound = page.getByRole('switch', { name: 'Sonido de avisos' });
  const blockedWarning = page.getByText(/El navegador bloqueó el sonido/);
  try {
    await page.goto('/caja');
    await expect(sound).toHaveAttribute('aria-checked', 'false');
    await page.evaluate(() => localStorage.setItem('test:audio-allowed', '1'));

    // Apagado: un aviso no suena.
    await bill('1');
    await expect(notice(page, 'La mesa 1 pidió la cuenta')).toBeVisible({ timeout: 20_000 });
    expect(await tones()).toBe(0);

    // Se activa con el botón: suena una vez para probarlo (dos notas) y queda recordado en este equipo.
    await sound.click();
    await expect(sound).toHaveAttribute('aria-checked', 'true');
    await expect.poll(tones).toBe(2);
    await page.reload();
    await expect(sound).toHaveAttribute('aria-checked', 'true');
    await expect(blockedWarning).toHaveCount(0);

    // Encendido, la cuenta siguiente suena.
    await bill('2');
    await expect(notice(page, 'La mesa 2 pidió la cuenta')).toBeVisible({ timeout: 20_000 });
    // Suena la comanda enviada o la cuenta (una o dos veces, según lleguen juntas o separadas).
    await expect.poll(tones).toBeGreaterThanOrEqual(2);

    // Si el navegador lo bloquea hasta que la persona toque la pantalla, la app lo dice, y deja de decirlo después del toque.
    await page.evaluate(() => localStorage.setItem('test:audio-allowed', '0'));
    await page.reload();
    await expect(sound).toHaveAttribute('aria-checked', 'true');
    await expect(blockedWarning).toBeVisible();
    await bill('3');
    await expect(notice(page, 'La mesa 3 pidió la cuenta')).toBeVisible({ timeout: 20_000 });
    expect(await tones()).toBe(0);
    await page.evaluate(() => localStorage.setItem('test:audio-allowed', '1'));
    await page.mouse.click(640, 400);
    await expect(blockedWarning).toHaveCount(0);
    await bill('4');
    await expect(notice(page, 'La mesa 4 pidió la cuenta')).toBeVisible({ timeout: 20_000 });
    await expect.poll(tones).toBeGreaterThanOrEqual(2);

    // Apagarlo lo recuerda también.
    await sound.click();
    await expect(sound).toHaveAttribute('aria-checked', 'false');
    await page.reload();
    await expect(sound).toHaveAttribute('aria-checked', 'false');
  } finally { await cashier.context.close(); }
});
