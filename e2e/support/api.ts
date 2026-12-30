import { randomUUID } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { accounts, seedPassword, supabaseKey, supabaseUrl, type Account } from './env.ts';

/** Estas llamadas no usan Realtime; el transporte vacío evita exigir WebSocket nativo en Node 20. */
const noRealtime = class {} as never;

/** Cliente de la base local con la sesión de una cuenta de prueba: arma el estado previo de una prueba sin pasar por la pantalla. */
export async function asUser(account: Account): Promise<SupabaseClient> {
  const client = createClient(supabaseUrl(), supabaseKey(), { auth: { persistSession: false, autoRefreshToken: false }, realtime: { transport: noRealtime } });
  const { error } = await client.auth.signInWithPassword({ email: accounts[account].email, password: seedPassword() });
  if (error) throw new Error(`E2E: no pude iniciar sesión como ${accounts[account].email}: ${error.message}`);
  return client;
}

/** Falla con un mensaje claro si la llamada da error. Los datos vienen sin `null`: las consultas con `.single()` siempre traen fila, y las RPC sin resultado no se leen. */
async function must<T>(result: PromiseLike<{ data: T; error: { message: string } | null }>, what: string): Promise<NonNullable<T>> {
  const { data, error } = await result;
  if (error) throw new Error(`E2E: ${what} falló: ${error.message}`);
  return data as NonNullable<T>;
}

export async function openShift(client: SupabaseClient, cash: number) {
  await must(client.rpc('open_cash_shift', { p_id: randomUUID(), p_cash: cash }), 'abrir el turno');
}

export interface OrderLine { product: string; quantity?: number; modifiers?: string[] }

/** Abre la mesa, agrega las líneas y las envía. Devuelve el id del pedido. */
export async function sentOrder(client: SupabaseClient, tableNumber: string, lines: OrderLine[]): Promise<string> {
  const table = await must(client.from('dining_tables').select('id').eq('table_number', tableNumber).single(), `buscar la mesa ${tableNumber}`);
  const orderId = await must(client.rpc('open_table_order', { p_table_id: table.id }), `abrir la mesa ${tableNumber}`) as string;
  const itemIds: string[] = [];
  for (const line of lines) {
    const product = await must(client.from('products').select('id').eq('name', line.product).single(), `buscar ${line.product}`);
    const modifierIds: string[] = [];
    for (const name of line.modifiers ?? []) modifierIds.push((await must(client.from('modifiers').select('id').eq('name', name).single(), `buscar la opción ${name}`)).id);
    const itemId = randomUUID();
    await must(client.rpc('add_order_item', { p_order_id: orderId, p_product_id: product.id, p_quantity: line.quantity ?? 1, p_notes: '', p_modifier_ids: modifierIds, p_item_id: itemId }), `agregar ${line.product}`);
    itemIds.push(itemId);
  }
  await must(client.rpc('send_order_items', { p_order_id: orderId, p_request_id: randomUUID(), p_item_ids: itemIds }), 'enviar el pedido');
  return orderId;
}

export async function requestBill(client: SupabaseClient, orderId: string) {
  await must(client.rpc('request_order_bill', { p_order_id: orderId }), 'pedir la cuenta');
}

/** Cobra en efectivo, justo. Hace falta un turno abierto. */
export async function settleCash(client: SupabaseClient, orderId: string) {
  const order = await must(client.from('orders').select('subtotal').eq('id', orderId).single(), 'leer el pedido');
  await must(client.rpc('settle_order', { p_order_id: orderId, p_payment_id: randomUUID(), p_method: 'CASH', p_tip: 0, p_cash_received: order.subtotal, p_expected_subtotal: order.subtotal, p_expected_paid: 0 }), 'cobrar el pedido');
}

/** Anula los pedidos abiertos (los dos de ejemplo del seed), como lo haría quien tiene permiso para anular. */
export async function cancelOpenOrders(client: SupabaseClient, except: string[] = []) {
  const open = await must(client.from('orders').select('id').eq('status', 'OPEN'), 'leer los pedidos abiertos');
  for (const order of open.filter(order => !except.includes(order.id))) await must(client.from('orders').update({ status: 'CANCELLED', cancellation_reason: 'Limpieza de la prueba' }).eq('id', order.id).select('id').single(), 'anular un pedido');
}

/** Realtime comprueba con RLS, al entregar un INSERT, que la fila siga ahí: si se borra al instante, el evento se pierde. */
const letRealtimeDeliver = () => new Promise(resolve => setTimeout(resolve, 700));

/** Agrega un producto pendiente y lo quita (un DELETE de `order_items`), como cuando alguien se arrepiente antes de enviar. */
export async function addAndRemovePendingItem(client: SupabaseClient, orderId: string, product: string) {
  const found = await must(client.from('products').select('id').eq('name', product).single(), `buscar ${product}`);
  const itemId = randomUUID();
  await must(client.rpc('add_order_item', { p_order_id: orderId, p_product_id: found.id, p_quantity: 1, p_notes: '', p_modifier_ids: [], p_item_id: itemId }), `agregar ${product}`);
  await letRealtimeDeliver();
  await must(client.from('order_items').delete().eq('id', itemId).select('id').single(), 'quitar el producto pendiente');
}

/** Crea una mesa y la borra (un DELETE de `dining_tables`), como lo haría el administrador. */
export async function createAndDeleteTable(client: SupabaseClient, tenantId: string, number: string) {
  const table = await must(client.from('dining_tables').insert({ tenant_id: tenantId, table_number: number, zone: 'Prueba' }).select('id').single(), 'crear la mesa');
  await letRealtimeDeliver();
  await must(client.from('dining_tables').delete().eq('id', table.id).select('id').single(), 'borrar la mesa');
}
