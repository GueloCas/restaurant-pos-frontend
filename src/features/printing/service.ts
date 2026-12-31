import { supabase } from '../../lib/supabase';
import type { PrintableOrder } from './model';
import { jsonObject } from '../../lib/rpc';
import { toTicket, type Ticket } from './tickets';

/** Cuántas horas atrás se muestran comandas: cubre un turno largo sin arrastrar las de días anteriores. */
const ticketHours = 24;

export async function fetchTickets(tenantId: string, signal: AbortSignal): Promise<Ticket[]> {
  const since = new Date(Date.now() - ticketHours * 3_600_000).toISOString();
  const { data, error } = await supabase.from('print_jobs').select('id, order_id, destination, status, created_at, payload, orders(status)')
    .eq('tenant_id', tenantId).in('destination', ['KITCHEN', 'BAR']).gte('created_at', since).order('created_at', { ascending: false }).limit(200).abortSignal(signal);
  if (error) throw error;
  return (data ?? []).flatMap(row => toTicket(row) ?? []);
}

export async function markTicketPrinted(id: string) {
  const { error } = await supabase.rpc('mark_print_job_printed', { p_job_id: id });
  if (error) throw error;
}
export async function fetchPrintableOrder(orderId: string, signal: AbortSignal): Promise<PrintableOrder> {
  const { data, error } = await supabase.rpc('order_print_data', { p_order_id: orderId }).abortSignal(signal);
  if (error) throw error;
  const order = jsonObject(data);
  if (!order || !Array.isArray(order.items)) throw new Error('Invalid printable order');
  return order as unknown as PrintableOrder;
}
