import type { BoardOrder } from '../dashboard/model';
import type { Extra, Modifier, ModifierGroup, ModifierLink, OrderLine } from './service';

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

export const isUuid = (value: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

/** Sin tildes ni mayúsculas, para buscar en la carta. */
export const normalizeText = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function filterProducts<T extends { name: string; category_id: string }>(products: T[], search: string, category: string): T[] {
  const text = normalizeText(search.trim());
  return products.filter(product => (!category || product.category_id === category) && normalizeText(product.name).includes(text));
}

/** Grupos de opciones de un producto, en el orden de sus vínculos. */
export function productGroups(productId: string, links: ModifierLink[], groups: ModifierGroup[]): ModifierGroup[] {
  return links.filter(link => link.product_id === productId)
    .map(link => groups.find(group => group.id === link.modifier_group_id))
    .filter(group => group !== undefined);
}

const chosenIn = (groupId: string, modifiers: Modifier[], selected: string[]) =>
  modifiers.filter(modifier => modifier.group_id === groupId && selected.includes(modifier.id)).length;

export function validSelection(groups: ModifierGroup[], modifiers: Modifier[], selected: string[]) {
  return groups.every(group => {
    const count = chosenIn(group.id, modifiers, selected);
    return count >= group.min_selections && count <= group.max_selections;
  });
}

/** Marca o desmarca una opción. Con máximo 1 reemplaza la anterior; con el grupo lleno no agrega más. */
export function toggleModifier(selected: string[], modifierId: string, group: ModifierGroup, modifiers: Modifier[]): string[] {
  if (selected.includes(modifierId)) return selected.filter(id => id !== modifierId);
  if (group.max_selections === 1) return [...selected.filter(id => !modifiers.some(option => option.id === id && option.group_id === group.id)), modifierId];
  return chosenIn(group.id, modifiers, selected) >= group.max_selections ? selected : [...selected, modifierId];
}

export const validQuantity = (quantity: number) => Number.isInteger(quantity) && quantity >= 1 && quantity <= 99;

/** Precio estimado antes de guardar; el definitivo lo calcula la base. */
export function estimatedTotal(price: number, modifiers: Modifier[], selected: string[], quantity: number) {
  return quantity * (price + modifiers.filter(modifier => selected.includes(modifier.id)).reduce((sum, modifier) => sum + modifier.extra_price, 0));
}

export interface LineView {
  id: string;
  name: string;
  quantity: number;
  total: number;
  extras: Extra[];
  notes: string | null;
  status: string;
  cancelled: boolean;
  /** Líneas de la base que se muestran juntas en esta (ver groupLines). */
  parts?: LineView[];
}

/**
 * Para mostrar: junta las líneas iguales (mismo producto, opciones, nota, precio y estado) aunque se hayan enviado por
 * separado. En la base siguen aparte, porque cada envío tiene su comanda.
 */
export function groupLines(lines: LineView[]): LineView[] {
  const groups = new Map<string, LineView>();
  for (const line of lines) {
    const extras = line.extras.map(extra => `${extra.name}:${extra.extra_price}`).sort();
    const key = JSON.stringify([line.name, line.status, line.cancelled, line.notes, line.total / line.quantity, extras]);
    const group = groups.get(key);
    if (group) groups.set(key, { ...group, quantity: group.quantity + line.quantity, total: group.total + line.total, parts: [...(group.parts ?? [group]), line] });
    else groups.set(key, line);
  }
  return [...groups.values()];
}

export function lineViews(lines: OrderLine[], extras: Extra[], products: { id: string; name: string }[]): LineView[] {
  return lines.map(line => {
    const own = extras.filter(extra => extra.order_item_id === line.id);
    return {
      id: line.id,
      name: line.custom_name ?? products.find(product => product.id === line.product_id)?.name ?? 'Producto',
      quantity: line.quantity,
      total: line.quantity * (line.unit_price + own.reduce((sum, extra) => sum + extra.extra_price, 0)),
      extras: own,
      notes: line.notes,
      status: line.status,
      cancelled: line.cancelled_at !== null,
    };
  });
}

export const pendingLines = (lines: LineView[]) => lines.filter(line => line.status === 'PENDING' && !line.cancelled);

/** El mesero solo edita sus pedidos; administración y caja, cualquiera. La base aplica la misma regla. */
export function canEditOrder(access: { own: boolean; others: boolean }, userId: string | undefined, waiterId: string | null) {
  return access.others || (access.own && userId !== undefined && waiterId === userId);
}

export type OrderAction = 'open' | 'add' | 'change' | 'send' | 'serve';

export function orderError(action: OrderAction, error: unknown): string {
  const row = typeof error === 'object' && error !== null ? error as Record<string, unknown> : {};
  const message = String(row.message ?? '');
  if (message.includes('LINE_CHANGED')) return 'El producto ya cambió. Cierra y revisa el pedido antes de reintentar.';
  if (message.includes('TABLE_NOT_AVAILABLE')) return 'La mesa ya no está disponible. Actualiza el salón para revisar su estado.';
  if (message.includes('MODIFIER_UNAVAILABLE')) return 'Una de las opciones elegidas ya no está disponible. Elige otra.';
  if (message.includes('Product is not available')) return 'El producto se agotó. Elige otro.';
  if (message.includes('PRODUCT_UNAVAILABLE')) return action === 'send' ? 'Hay un producto agotado entre los pendientes. Quítalo para enviar el resto.' : 'El producto se agotó. Elige otro.';
  if (message.includes('INVALID_SELECTION')) return 'Las opciones del producto cambiaron. Vuelve a elegirlas.';
  if (message.includes('PENDING_ITEMS_CHANGED')) return 'Los productos pendientes cambiaron. Revisa la lista y vuelve a enviar.';
  if (message.includes('ORDER_NOT_OPEN') || message.includes('Order must be open') || message.includes('Order unavailable')) return 'Este pedido ya no está abierto.';
  if (row.code === '42501') return 'Tu cuenta no puede modificar este pedido.';
  if (row.code === 'PGRST116') return 'El producto ya cambió. Revisa el pedido antes de reintentar.';
  if (action === 'open') return 'No pudimos confirmar la apertura. Actualiza antes de reintentar: puede que otra persona ya haya abierto el pedido.';
  if (action === 'add') return 'No pudimos confirmar el producto. Reintenta con las mismas opciones: no se duplicará.';
  if (action === 'send') return 'No pudimos confirmar el envío. Reintenta: las comandas no se duplicarán.';
  return 'No pudimos confirmar el cambio. Revisa el pedido antes de reintentar.';
}

export const unsentAlertMinutes = 5;

/** "Mis mesas": las propias, o todas si quien mira puede supervisar y lo pidió. Conserva el orden de la base. */
export function visibleOrders(board: BoardOrder[], userId: string | undefined, all: boolean) {
  return all ? board : board.filter(order => order.waiter_id === userId);
}

/** Pedidos con productos sin enviar hace más de 5 minutos. */
export function staleUnsent(board: BoardOrder[], now: Date = new Date()) {
  return board.filter(order => order.items_pending > 0 && order.oldest_pending_at !== null
    && now.getTime() - new Date(order.oldest_pending_at).getTime() > unsentAlertMinutes * 60_000);
}

/**
 * Línea pendiente a la que se le puede sumar lo que se está agregando: mismo producto, mismas opciones y misma nota, sin
 * pasar de 99. Lo ya enviado nunca se suma, para que la comanda nueva salga solo con lo agregado.
 */
export function mergeableLine<L extends { id: string; product_id: string | null; quantity: number; notes: string | null; status: string; cancelled_at: string | null }>(
  lines: L[], extras: { order_item_id: string; modifier_id: string }[], productId: string, choice: { quantity: number; notes: string; modifierIds: string[] }): L | undefined {
  const wanted = [...choice.modifierIds].sort().join();
  return lines.find(line => line.product_id === productId && line.status === 'PENDING' && line.cancelled_at === null
    && (line.notes ?? '') === choice.notes.trim() && line.quantity + choice.quantity <= 99
    && extras.filter(extra => extra.order_item_id === line.id).map(extra => extra.modifier_id).sort().join() === wanted);
}

export const lineCount = (order: BoardOrder) => order.items_pending + order.items_sent + order.items_served;

/** Pedidos que alguien ya vio, con su huella al verlos. */
export type SeenOrders = Record<string, string>;

export const orderSignature = (order: BoardOrder) =>
  [order.table_status, order.items_pending, order.items_sent, order.items_served, order.total_amount].join('|');

/** Pedidos nuevos o con cambios desde que se abrieron. Sin registro previo, ninguno. */
export function changedOrders(board: BoardOrder[], seen: SeenOrders | null): Set<string> {
  return new Set(seen ? board.filter(order => seen[order.order_id] !== orderSignature(order)).map(order => order.order_id) : []);
}

/** Registro tras mostrar el tablero: la primera vez da todo por visto; después solo olvida los pedidos cerrados. */
export function nextSeen(board: BoardOrder[], seen: SeenOrders | null): SeenOrders {
  return Object.fromEntries(board.flatMap(order => {
    const value = seen ? seen[order.order_id] : orderSignature(order);
    return value === undefined ? [] : [[order.order_id, value]];
  }));
}
