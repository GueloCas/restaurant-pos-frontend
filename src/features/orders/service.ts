import { supabase } from '../../lib/supabase';
import { nullableArg } from '../../lib/rpc';
import { fetchCatalog } from '../catalog/service';
import { jsonObject } from '../../lib/rpc';
import type { BoardOrder } from '../dashboard/model';

export interface OrderLine { id: string; product_id: string | null; custom_name: string | null; quantity: number; unit_price: number; notes: string | null; status: string; cancelled_at: string | null }
export interface Extra { id: string; order_item_id: string; modifier_id: string; name: string; extra_price: number }
export interface Modifier { id: string; group_id: string; name: string; extra_price: number; is_available: boolean | null }
export interface ModifierGroup { id: string; name: string; min_selections: number; max_selections: number }
export interface ModifierLink { product_id: string; modifier_group_id: string; sort_order: number | null }
export interface PrintJob { id: string; dispatch_id: string | null; destination: string; status: string; created_at: string | null }

export async function openTableOrder(tableId: string): Promise<string> {
  const { data, error } = await supabase.rpc('open_table_order', { p_table_id: tableId });
  if (error) throw error;
  if (typeof data !== 'string') throw new Error('Invalid order response');
  return data;
}
/** Todos los pedidos abiertos del restaurante: primero los que pidieron la cuenta, después por antigüedad. */
export async function fetchOpenOrdersBoard(signal: AbortSignal): Promise<BoardOrder[]> {
  const { data, error } = await supabase.rpc('open_orders_board').abortSignal(signal);
  if (error) throw error;
  return data ?? [];
}
// The database guard stamps cancelled_at/cancelled_by, rejects orders with completed payments,
// and the sync_table_status trigger frees the table.
export async function cancelOrder(tenantId: string, orderId: string, reason: string) {
  const { error } = await supabase.from('orders').update({ status: 'CANCELLED', cancellation_reason: reason.trim() }).eq('tenant_id', tenantId).eq('id', orderId).eq('status', 'OPEN').select('id').single();
  if (error) throw error;
}
/** Anula unidades de una línea ya enviada. La base exige admin o cajero y un motivo, y guarda quién y cuándo. */
export async function cancelOrderLine(lineId: string, units: number, quantity: number, reason: string) {
  const { error } = await supabase.rpc('cancel_order_item_units', { p_item_id: lineId, p_units: units, p_expected_quantity: quantity, p_reason: reason.trim() });
  if (error) throw error;
}
/** Cargo manual, fuera de la carta. Con destino sale de inmediato como comanda; la base exige admin o cajero. */
export async function addCustomCharge(charge: { orderId: string; itemId: string; name: string; price: number; quantity: number; destination: string | null }) {
  const { error } = await supabase.rpc('add_custom_charge', { p_order_id: charge.orderId, p_item_id: charge.itemId, p_name: charge.name.trim(), p_price: charge.price, p_quantity: charge.quantity, p_destination: nullableArg(charge.destination) });
  if (error) throw error;
}
export async function fetchOrderEditor(tenantId: string, orderId: string, signal: AbortSignal) {
  const [catalog, lines, groups, modifiers, links, jobs] = await Promise.all([
    fetchCatalog(tenantId, signal),
    supabase.from('order_items').select('id, product_id, custom_name, quantity, unit_price, notes, status, cancelled_at').eq('tenant_id', tenantId).eq('order_id', orderId).order('created_at').order('id').abortSignal(signal),
    supabase.from('modifier_groups').select('id, name, min_selections, max_selections').eq('tenant_id', tenantId).abortSignal(signal),
    supabase.from('modifiers').select('id, group_id, name, extra_price, is_available').eq('tenant_id', tenantId).order('name').abortSignal(signal),
    supabase.from('product_modifier_groups').select('product_id, modifier_group_id, sort_order').eq('tenant_id', tenantId).order('sort_order').abortSignal(signal),
    supabase.from('print_jobs').select('id, dispatch_id, destination, status, created_at').eq('tenant_id', tenantId).eq('order_id', orderId).in('destination', ['KITCHEN', 'BAR']).order('created_at', { ascending: false }).abortSignal(signal),
  ]);
  for (const result of [lines, groups, modifiers, links, jobs]) if (result.error) throw result.error;
  const items: OrderLine[] = lines.data ?? [];
  const extras = items.length ? await supabase.from('order_item_modifiers').select('id, order_item_id, modifier_id, name, extra_price').eq('tenant_id', tenantId).in('order_item_id', items.map(item => item.id)).abortSignal(signal) : { data: [], error: null };
  if (extras.error) throw extras.error;
  return { catalog, lines: items, extras: (extras.data ?? []) as Extra[], groups: (groups.data ?? []) as ModifierGroup[], modifiers: (modifiers.data ?? []) as Modifier[], links: (links.data ?? []) as ModifierLink[], jobs: (jobs.data ?? []) as PrintJob[] };
}

export async function sendOrderItems(orderId: string, requestId: string, itemIds: string[]) {
  const { data, error } = await supabase.rpc('send_order_items', { p_order_id: orderId, p_request_id: requestId, p_item_ids: itemIds });
  if (error) throw error;
  const result = jsonObject(data);
  if (!result || typeof result.item_count !== 'number' || !Array.isArray(result.jobs)) throw new Error('Invalid dispatch response');
}

/** Marca como servidas unidades de una línea enviada; si son menos que la línea, la base la divide. */
export async function serveOrderLine(lineId: string, units: number, quantity: number) {
  const { error } = await supabase.rpc('serve_order_item_units', { p_item_id: lineId, p_units: units, p_expected_quantity: quantity });
  if (error) throw error;
}
export interface NewOrderItem { orderId: string; productId: string; quantity: number; notes: string; modifierIds: string[]; itemId: string }
export async function addOrderItem(item: NewOrderItem) {
  const { error } = await supabase.rpc('add_order_item', { p_order_id: item.orderId, p_product_id: item.productId, p_quantity: item.quantity, p_notes: item.notes, p_modifier_ids: item.modifierIds, p_item_id: item.itemId });
  if (error) throw error;
}
export async function changeQuantity(tenantId: string, orderId: string, itemId: string, quantity: number, previous?: number) {
  let query = supabase.from('order_items').update({ quantity }).eq('tenant_id', tenantId).eq('order_id', orderId).eq('id', itemId).eq('status', 'PENDING').is('cancelled_at', null);
  // Con `previous`, solo cambia si nadie movió la cantidad entretanto (así un reintento no suma dos veces).
  if (previous !== undefined) query = query.eq('quantity', previous);
  const { error } = await query.select('id').single();
  if (error) throw error;
}
export async function removePendingItem(tenantId: string, orderId: string, itemId: string) {
  const { error } = await supabase.from('order_items').delete().eq('tenant_id', tenantId).eq('order_id', orderId).eq('id', itemId).eq('status', 'PENDING').is('cancelled_at', null).select('id').single();
  if (error) throw error;
}
