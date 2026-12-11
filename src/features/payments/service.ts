import { supabase } from '../../lib/supabase';
import { jsonObject, nullableArg } from '../../lib/rpc';
import { isUuid, lineViews } from '../orders/model';
import { fetchOpenOrdersBoard, fetchOrderEditor } from '../orders/service';

export const methods = { CASH: 'Efectivo', DEBIT: 'Débito', CREDIT: 'Crédito', TRANSFER: 'Transferencia' };
export type PaymentMethod = keyof typeof methods;
export interface Settlement { payment_id: string; amount: number; change: number; order_id: string; status: string }
export async function requestBill(orderId: string) {
  const { error } = await supabase.rpc('request_order_bill', { p_order_id: orderId });
  if (error) throw error;
}
/** Todo lo que muestra el cobro de un pedido, o null si el pedido no existe para este restaurante. */
export async function fetchCheckout(tenantId: string, orderId: string, signal: AbortSignal) {
  if (!isUuid(orderId)) return null;
  const order = await supabase.from('orders').select('id, table_id, status, subtotal, tip_amount, created_at').eq('tenant_id', tenantId).eq('id', orderId).abortSignal(signal).maybeSingle();
  if (order.error) throw order.error;
  if (!order.data) return null;
  const [table, payments, board, editor] = await Promise.all([
    supabase.from('dining_tables').select('table_number, zone').eq('tenant_id', tenantId).eq('id', order.data.table_id).abortSignal(signal).maybeSingle(),
    supabase.from('payments').select('id, amount, status, change_amount').eq('tenant_id', tenantId).eq('order_id', orderId).abortSignal(signal),
    fetchOpenOrdersBoard(signal),
    fetchOrderEditor(tenantId, orderId, signal),
  ]);
  if (table.error) throw table.error;
  if (payments.error) throw payments.error;
  const completed = (payments.data ?? []).filter(payment => payment.status === 'COMPLETED');
  return {
    order: order.data,
    table: table.data,
    row: board.find(item => item.order_id === orderId) ?? null,
    lines: lineViews(editor.lines, editor.extras, editor.catalog.products),
    paid: completed.reduce((sum, payment) => sum + payment.amount, 0),
    change: completed.reduce((sum, payment) => sum + (payment.change_amount ?? 0), 0),
  };
}
export async function settleOrder(input: { orderId: string; paymentId: string; method: PaymentMethod; tip: number; cashReceived: number | null; expectedSubtotal: number; expectedPaid: number }): Promise<Settlement> {
  const { data, error } = await supabase.rpc('settle_order', { p_order_id: input.orderId, p_payment_id: input.paymentId, p_method: input.method, p_tip: input.tip, p_cash_received: nullableArg(input.cashReceived), p_expected_subtotal: input.expectedSubtotal, p_expected_paid: input.expectedPaid });
  if (error) throw error;
  const settlement = jsonObject(data);
  if (!settlement || settlement.status !== 'CLOSED' || typeof settlement.amount !== 'number' || typeof settlement.change !== 'number') throw new Error('Invalid settlement response');
  return settlement as unknown as Settlement;
}
