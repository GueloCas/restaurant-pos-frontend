export const cancellationReasonLimit = 200;

export function validCancellationReason(reason: string) {
  const value = reason.trim();
  return value.length >= 3 && value.length <= cancellationReasonLimit;
}

export function cancelOrderError(error: unknown): string {
  const row = typeof error === 'object' && error !== null ? error as Record<string, unknown> : {};
  const message = String(row.message ?? '');
  if (message.includes('Refund payments before cancellation')) return 'El pedido tiene pagos registrados. Devuelve los pagos desde Ventas antes de anularlo.';
  if (message.includes('Finalized orders are immutable') || row.code === 'PGRST116') return 'Este pedido ya no está abierto. Actualiza la mesa para revisar su estado.';
  if (message.includes('Cancellation requires supervisor and reason')) return 'Indica el motivo de la anulación. Solo administración o caja pueden anular pedidos.';
  if (row.code === '42501') return 'Tu cuenta no tiene permiso para anular este pedido.';
  return 'No pudimos confirmar la anulación. Actualiza la mesa para revisar si el pedido sigue abierto antes de reintentar.';
}
