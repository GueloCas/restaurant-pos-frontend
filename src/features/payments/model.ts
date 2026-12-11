export function paymentError(error: unknown): string {
  const message = typeof error === 'object' && error !== null && 'message' in error ? String(error.message) : '';
  if (message.includes('NO_OPEN_CASH_SHIFT')) return 'Abre un turno en Caja antes de registrar el cobro.';
  if (message.includes('ORDER_CHANGED')) return 'El pedido o los pagos cambiaron. Actualiza la mesa y revisa el importe antes de cobrar.';
  if (message.includes('UNSENT_ITEMS')) return 'Hay productos pendientes de enviar. Envía las comandas antes de solicitar la cuenta o cobrar.';
  if (message.includes('INSUFFICIENT_CASH')) return 'El efectivo recibido no alcanza para cubrir el saldo.';
  if (message.includes('EMPTY_ORDER')) return 'El pedido no tiene productos para cobrar.';
  if (message.includes('ORDER_NOT_OPEN')) return 'Este pedido ya no está abierto. Actualiza la mesa para revisar su estado.';
  if (message.includes('REQUEST_CONFLICT')) return 'Este intento ya tiene un registro distinto. Actualiza la mesa antes de continuar.';
  return 'No pudimos confirmar la operación. Actualiza la mesa para revisar su estado. Puedes reintentar el mismo cobro sin duplicarlo.';
}
export function validPesos(value: number) { return Number.isSafeInteger(value) && value >= 0 && value <= 1_000_000_000_000; }

/** Por qué un pedido no se puede cobrar. La base aplica las mismas reglas al cobrar. */
export type ChargeBlocker = 'empty' | 'pending';

export const chargeBlockerLabels: Record<ChargeBlocker, string> = { empty: 'Sin productos', pending: 'Pendientes sin enviar' };

/** Recibe los conteos de líneas no anuladas (los mismos de open_orders_board). */
export function chargeBlocker(lines: { items_pending: number; items_sent: number; items_served: number }, subtotal: number): ChargeBlocker | null {
  if (lines.items_pending > 0) return 'pending';
  return lines.items_sent + lines.items_served === 0 || subtotal <= 0 ? 'empty' : null;
}

/** Desde cuándo espera: la hora en que pidió la cuenta o, si no quedó registrada, la apertura del pedido. */
export function waitStart(order: { bill_requested: boolean; bill_requested_at: string | null; created_at: string }) {
  const exact = order.bill_requested && order.bill_requested_at !== null;
  return { from: exact ? order.bill_requested_at! : order.created_at, sinceBill: exact };
}

export type TipMode = 'none' | 'ten' | 'custom';

export const suggestedTip = (subtotal: number) => Math.round(subtotal * 0.1);

/** Propina en pesos, o null si el monto libre no es válido. */
export function tipAmount(mode: TipMode, custom: string, subtotal: number): number | null {
  if (mode === 'none') return 0;
  const value = mode === 'ten' ? suggestedTip(subtotal) : custom.trim() === '' ? NaN : Number(custom);
  return validPesos(value) ? value : null;
}

/**
 * Cifras del cobro. balance es null si no hay nada válido que cobrar; change, si el efectivo no alcanza.
 * received solo se usa en efectivo (null en los demás medios).
 */
export function paymentTotals(input: { subtotal: number; tip: number | null; paid: number; cash: boolean; received: string }) {
  const due = input.tip === null ? NaN : input.subtotal + input.tip - input.paid;
  const balance = validPesos(due) && due > 0 ? due : null;
  const received = input.cash && input.received.trim() !== '' ? Number(input.received) : null;
  const enough = balance !== null && received !== null && validPesos(received) && received >= balance;
  return {
    balance,
    received,
    change: enough ? received - balance : null,
    ready: balance !== null && (!input.cash || enough),
  };
}
