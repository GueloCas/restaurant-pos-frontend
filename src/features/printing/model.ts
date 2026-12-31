export type PrintScope = 'ALL' | 'KITCHEN' | 'BAR';
export const printLabels: Record<PrintScope, string> = { ALL: 'Pedido completo', KITCHEN: 'Cocina', BAR: 'Barra' };
export interface PrintItem {
  id: string; name: string; destination: string | null; quantity: number; unit_price: number;
  notes: string | null; status: string; extras: { name: string; extra_price: number }[];
}
export interface PrintableOrder {
  id: string; status: string; created_at: string | null; subtotal: number; tip: number; total: number;
  table_number: string; zone: string; items: PrintItem[];
}
/** Las líneas iguales salen sumadas, aunque se hayan enviado por separado. */
export function printItems(order: PrintableOrder, scope: PrintScope) {
  const items = new Map<string, PrintItem>();
  for (const item of order.items.filter(item => scope === 'ALL' || item.destination === scope)) {
    const extras = item.extras.map(extra => `${extra.name}:${extra.extra_price}`).sort();
    // Para cocina o barra da igual si ya está servido; lo pendiente de enviar sí se distingue.
    const key = JSON.stringify([item.name, item.destination, item.unit_price, item.notes, item.status === 'PENDING', extras]);
    const same = items.get(key);
    items.set(key, same ? { ...same, quantity: same.quantity + item.quantity } : item);
  }
  return [...items.values()];
}
export function printItemTotal(item: PrintItem) {
  return item.quantity * (item.unit_price + item.extras.reduce((sum, extra) => sum + extra.extra_price, 0));
}
