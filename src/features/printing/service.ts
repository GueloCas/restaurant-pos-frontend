import { supabase } from '../../lib/supabase';
import type { PrintableOrder } from './model';
import { jsonObject } from '../../lib/rpc';
export async function fetchPrintableOrder(orderId: string, signal: AbortSignal): Promise<PrintableOrder> {
  const { data, error } = await supabase.rpc('order_print_data', { p_order_id: orderId }).abortSignal(signal);
  if (error) throw error;
  const order = jsonObject(data);
  if (!order || !Array.isArray(order.items)) throw new Error('Invalid printable order');
  return order as unknown as PrintableOrder;
}
