import { supabase } from '../../lib/supabase';
import { jsonObject } from '../../lib/rpc';
import { fetchStaffDirectory } from '../staff/service';
import { chileRange, pageSize } from './model';

export interface Sale {
  id: string; order_id: string; amount: number; payment_method: string;
  status: string; created_at: string; table_number: string | null; zone: string | null;
}
export interface SalesHistory { count: number; collected: number; tips: number; refunded: number; rows: Sale[] }
export interface SaleDetail {
  refunds: { payment_id: string; reason: string; created_at: string }[];
  id: string; status: string; subtotal: number; tip: number; total: number;
  items: { id: string; name: string; quantity: number; unit_price: number; notes: string | null; cancelled_at: string | null; extras: { name: string; extra_price: number }[] }[];
  payments: { id: string; amount: number; method: string; status: string; created_at: string; cash_received: number | null; change: number | null }[];
}
export async function fetchSales(from: string, to: string, page: number, signal: AbortSignal): Promise<SalesHistory> {
  const { data, error } = await supabase.rpc('sales_history', { p_from: from, p_to: to, p_page: page }).abortSignal(signal);
  if (error) throw error;
  const history = jsonObject(data);
  if (!history || !Array.isArray(history.rows)) throw new Error('Invalid sales response');
  return history as unknown as SalesHistory;
}
export async function fetchSaleDetail(orderId: string, signal: AbortSignal): Promise<SaleDetail> {
  const { data, error } = await supabase.rpc('sale_order_detail', { p_order_id: orderId }).abortSignal(signal);
  if (error) throw error;
  const raw = jsonObject(data);
  if (!raw || !Array.isArray(raw.items) || !Array.isArray(raw.payments)) throw new Error('Invalid sale detail');
  const detail = raw as unknown as Omit<SaleDetail, 'refunds'>;
  const paymentIds = detail.payments.map(payment => payment.id);
  const refunds = paymentIds.length ? await supabase.from('payment_refunds').select('payment_id,reason,created_at').in('payment_id', paymentIds).abortSignal(signal) : { data: [], error: null };
  if (refunds.error) throw refunds.error;
  return { ...detail, refunds: refunds.data ?? [] };
}

export async function refundPayment(paymentId: string, reason: string) {
  const { data, error } = await supabase.rpc('refund_payment', { p_payment_id: paymentId, p_reason: reason.trim() });
  if (error) throw error;
  if (typeof data !== 'string') throw new Error('Invalid refund response');
}

async function lookups(tenantId: string, tableIds: string[], signal: AbortSignal) {
  const [tables, staff] = await Promise.all([
    tableIds.length ? supabase.from('dining_tables').select('id, table_number, zone').eq('tenant_id', tenantId).in('id', tableIds).abortSignal(signal) : Promise.resolve({ data: [], error: null }),
    fetchStaffDirectory(signal),
  ]);
  if (tables.error) throw tables.error;
  return {
    table: (id: string | undefined) => tables.data?.find(item => item.id === id),
    person: (id: string | null) => staff.find(member => member.id === id)?.full_name ?? null,
  };
}

export interface Cancellation { id: string; table_number: string | null; zone: string | null; subtotal: number; cancelled_at: string; cancelled_by_name: string | null; reason: string }
/** Pedidos anulados con su motivo, quién y cuándo, entre dos días (AAAA-MM-DD, hora de Chile). */
export async function fetchCancellations(tenantId: string, from: string, to: string, page: number, signal: AbortSignal): Promise<{ rows: Cancellation[]; count: number }> {
  const { start, end } = chileRange(from, to);
  const { data, count, error } = await supabase.from('orders').select('id, table_id, subtotal, cancelled_at, cancelled_by, cancellation_reason', { count: 'exact' })
    .eq('tenant_id', tenantId).eq('status', 'CANCELLED').gte('cancelled_at', start).lt('cancelled_at', end)
    .order('cancelled_at', { ascending: false }).order('id', { ascending: false }).range(page * pageSize, page * pageSize + pageSize - 1).abortSignal(signal);
  if (error) throw error;
  const orders = data ?? [];
  const { table, person } = await lookups(tenantId, [...new Set(orders.map(order => order.table_id))], signal);
  return {
    count: count ?? 0,
    rows: orders.map(order => ({
      id: order.id, subtotal: order.subtotal, cancelled_at: order.cancelled_at ?? '', reason: order.cancellation_reason ?? '',
      table_number: table(order.table_id)?.table_number ?? null, zone: table(order.table_id)?.zone ?? null, cancelled_by_name: person(order.cancelled_by),
    })),
  };
}

export interface Refund { id: string; payment_id: string; order_id: string | null; amount: number; method: string | null; reason: string; created_at: string; refunded_by_name: string | null; table_number: string | null; zone: string | null }
/** Devoluciones registradas entre dos días (AAAA-MM-DD, hora de Chile), por la fecha en que se devolvieron. */
export async function fetchRefunds(tenantId: string, from: string, to: string, page: number, signal: AbortSignal): Promise<{ rows: Refund[]; count: number }> {
  const { start, end } = chileRange(from, to);
  const { data, count, error } = await supabase.from('payment_refunds').select('id, payment_id, amount, reason, refunded_by, created_at', { count: 'exact' })
    .eq('tenant_id', tenantId).gte('created_at', start).lt('created_at', end)
    .order('created_at', { ascending: false }).order('id', { ascending: false }).range(page * pageSize, page * pageSize + pageSize - 1).abortSignal(signal);
  if (error) throw error;
  const refunds = data ?? [];
  const payments = refunds.length ? await supabase.from('payments').select('id, order_id, payment_method').eq('tenant_id', tenantId).in('id', refunds.map(refund => refund.payment_id)).abortSignal(signal) : { data: [], error: null };
  if (payments.error) throw payments.error;
  const orders = payments.data?.length ? await supabase.from('orders').select('id, table_id').eq('tenant_id', tenantId).in('id', payments.data.map(payment => payment.order_id)).abortSignal(signal) : { data: [], error: null };
  if (orders.error) throw orders.error;
  const { table, person } = await lookups(tenantId, [...new Set((orders.data ?? []).map(order => order.table_id))], signal);
  return {
    count: count ?? 0,
    rows: refunds.map(refund => {
      const payment = payments.data?.find(item => item.id === refund.payment_id);
      const found = table(orders.data?.find(order => order.id === payment?.order_id)?.table_id);
      return {
        id: refund.id, payment_id: refund.payment_id, order_id: payment?.order_id ?? null, amount: refund.amount, method: payment?.payment_method ?? null, reason: refund.reason, created_at: refund.created_at,
        refunded_by_name: person(refund.refunded_by), table_number: found?.table_number ?? null, zone: found?.zone ?? null,
      };
    }),
  };
}
