// Comandas de cocina y barra: cada envío crea una por destino (print_jobs). Funciones puras, probadas en tests/tickets.test.mjs.
export type TicketDestination = 'KITCHEN' | 'BAR';
export const destinationLabels: Record<TicketDestination, string> = { KITCHEN: 'Cocina', BAR: 'Barra' };

export interface TicketItem { id: string; name: string; quantity: number; notes: string | null; extras: string[]; cancelledUnits: number }
export interface Ticket {
  id: string;
  orderId: string | null;
  destination: TicketDestination;
  tableNumber: string;
  zone: string;
  sentAt: string;
  sentBy: string | null;
  items: TicketItem[];
  printed: boolean;
  /** El pedido, o todo lo de esta comanda, se anuló después del envío: ya no hay que prepararlo. */
  cancelled: boolean;
}

export interface TicketRow {
  id: string; order_id: string | null; destination: string; status: string; created_at: string | null;
  payload: unknown; orders: { status: string | null } | null;
}

const record = (value: unknown): Record<string, unknown> | null => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
const text = (value: unknown) => typeof value === 'string' ? value : '';
const list = (value: unknown) => Array.isArray(value) ? value : [];

/** Lee lo que la base guardó al enviar. Devuelve null si la fila no es una comanda de cocina o barra con productos. */
/** `remaining` es la cantidad vigente de las líneas que hoy difieren de lo enviado (0 si se anuló completa). */
export function toTicket(row: TicketRow, remaining: ReadonlyMap<string, number> = new Map()): Ticket | null {
  const payload = record(row.payload);
  if (!payload || (row.destination !== 'KITCHEN' && row.destination !== 'BAR')) return null;
  const items = list(payload.items).flatMap((value): TicketItem[] => {
    const item = record(value);
    if (!item || typeof item.quantity !== 'number') return [];
    return [{
      id: text(item.id), name: text(item.name) || 'Producto', quantity: Math.min(item.quantity, remaining.get(text(item.id)) ?? item.quantity), notes: text(item.notes).trim() || null,
      extras: list(item.modifiers).map(extra => text(record(extra)?.name)).filter(Boolean),
      cancelledUnits: Math.max(item.quantity - (remaining.get(text(item.id)) ?? item.quantity), 0),
    }];
  });
  if (!items.length) return null;
  return {
    id: row.id, orderId: row.order_id, destination: row.destination, tableNumber: text(payload.table_number), zone: text(payload.zone),
    sentAt: text(payload.sent_at) || row.created_at || '', sentBy: text(payload.sent_by) || null, items,
    printed: row.status === 'PRINTED', cancelled: row.orders?.status === 'CANCELLED' || items.every(item => item.quantity === 0),
  };
}

/** Por imprimir: la más antigua primero (es la que más espera). El resto (impresas o anuladas): la más nueva primero. */
export function splitTickets(tickets: Ticket[]): { pending: Ticket[]; done: Ticket[] } {
  const oldestFirst = [...tickets].sort((a, b) => a.sentAt.localeCompare(b.sentAt) || a.destination.localeCompare(b.destination) || a.id.localeCompare(b.id));
  return {
    pending: oldestFirst.filter(ticket => !ticket.printed && !ticket.cancelled),
    done: oldestFirst.filter(ticket => ticket.printed || ticket.cancelled).reverse(),
  };
}
