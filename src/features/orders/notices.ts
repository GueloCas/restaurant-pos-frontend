// Avisos en pantalla que salen de comparar dos lecturas del tablero (open_orders_board). Todo es puro y se prueba en
// tests/notices.test.mjs; la pantalla solo decide dónde mostrarlos.
import type { BoardOrder } from '../dashboard/model';

export type NoticeKind = 'bill' | 'sent' | 'opened';
export type NoticeSpace = 'caja' | 'salon';

export interface BoardNotice {
  /** Identifica el cambio: el mismo cambio no avisa dos veces. */
  id: string;
  kind: NoticeKind;
  orderId: string;
  tableId: string;
  text: string;
}

/** Líneas que ya salieron a cocina o barra (enviadas o servidas). Agregar, quitar pendientes o servir no la mueven. */
export const dispatchedLines = (order: BoardOrder) => order.items_sent + order.items_served;

/**
 * Avisos entre dos lecturas del tablero.
 * - Sin lectura anterior (la primera carga) no hay avisos.
 * - Caja: una mesa abierta, productos enviados (hay comanda por imprimir) y una cuenta pedida. De un pedido que aparece
 *   por primera vez sale un solo aviso, el más urgente: cuenta, comanda o apertura.
 * - Salón: un pedido de una mesa que atiende `userId` con más líneas enviadas ("Pedido de la mesa 2 enviado").
 */
export function boardNotices(previous: BoardOrder[] | null, next: BoardOrder[], scope: { space: NoticeSpace; userId: string | undefined }): BoardNotice[] {
  if (!previous) return [];
  const before = new Map(previous.map(order => [order.order_id, order]));
  const notices: BoardNotice[] = [];
  for (const order of next) {
    const old = before.get(order.order_id);
    const add = (kind: NoticeKind, id: string, text: string) => { notices.push({ id, kind, orderId: order.order_id, tableId: order.table_id, text }); };
    // Con el total: si se anula una línea y se envía otra, el conteo se repite pero sigue siendo un envío nuevo.
    const sentId = `sent:${order.order_id}:${dispatchedLines(order)}:${order.total_amount}`;
    if (scope.space === 'caja') {
      const bill = order.bill_requested && !old?.bill_requested;
      const sent = dispatchedLines(order) > (old ? dispatchedLines(old) : 0) && (old !== undefined || !bill);
      if (sent) add('sent', sentId, `Mesa ${order.table_number}: comanda por imprimir`);
      if (bill) add('bill', `bill:${order.order_id}:${order.bill_requested_at ?? ''}`, `La mesa ${order.table_number} pidió la cuenta`);
      if (!old && !bill && !sent) add('opened', `opened:${order.order_id}`, `Se abrió la mesa ${order.table_number}${order.waiter_name ? ` (${order.waiter_name})` : ''}`);
    } else if (scope.userId && order.waiter_id === scope.userId && old && dispatchedLines(order) > dispatchedLines(old)) {
      add('sent', sentId, `Pedido de la mesa ${order.table_number} enviado`);
    }
  }
  return notices;
}

/**
 * Acciones que hizo este mismo equipo: su aviso no se muestra aquí. Se anotan ANTES de llamar a la base, porque la
 * señal en vivo puede llegar antes que la respuesta. Una marca vale una sola vez y caduca.
 */
export interface OwnActions {
  mark: (kind: NoticeKind, orderId: string) => void;
  unmark: (kind: NoticeKind, orderId: string) => void;
  /** true (y la gasta) si este equipo hizo esa acción hace poco. */
  take: (kind: NoticeKind, orderId: string) => boolean;
}

export function createOwnActions(now: () => number = Date.now, ttlMs = 30_000): OwnActions {
  const marks = new Map<string, number>();
  const key = (kind: NoticeKind, orderId: string) => `${kind}:${orderId}`;
  return {
    mark: (kind, orderId) => { marks.set(key(kind, orderId), now() + ttlMs); },
    unmark: (kind, orderId) => { marks.delete(key(kind, orderId)); },
    take: (kind, orderId) => {
      const until = marks.get(key(kind, orderId));
      marks.delete(key(kind, orderId));
      return until !== undefined && until >= now();
    },
  };
}

/** Un registro por pestaña del navegador: lo comparten las pantallas que hacen acciones y el vigía de avisos. */
export const ownActions = createOwnActions();

/** Anota que este equipo va a hacer la acción: su aviso no sale aquí. Devuelve cómo deshacerlo si la acción falla. */
export function markOwnAction(kind: NoticeKind, orderId: string): () => void {
  ownActions.mark(kind, orderId);
  return () => ownActions.unmark(kind, orderId);
}

/** Los avisos visibles. Un id ya mostrado no vuelve a entrar, y se conservan como mucho `limit` (los más nuevos; una cuenta pedida sale al final). */
export interface NoticeList {
  add: (notices: BoardNotice[]) => BoardNotice[];
  dismiss: (id: string) => void;
  clear: () => void;
  get: () => readonly BoardNotice[];
  subscribe: (listener: () => void) => () => void;
}

export function createNoticeList(limit = 3): NoticeList {
  let shown: readonly BoardNotice[] = [];
  const everShown = new Set<string>();
  const listeners = new Set<() => void>();
  const publish = (next: readonly BoardNotice[]) => { shown = next; for (const listener of [...listeners]) listener(); };
  return {
    add(notices) {
      const fresh = notices.filter(notice => !everShown.has(notice.id));
      for (const notice of fresh) everShown.add(notice.id);
      if (fresh.length) {
        const next = [...shown, ...fresh];
        while (next.length > limit) next.splice(Math.max(next.findIndex(notice => notice.kind !== 'bill'), 0), 1);
        publish(next);
      }
      return fresh;
    },
    dismiss(id) { if (shown.some(notice => notice.id === id)) publish(shown.filter(notice => notice.id !== id)); },
    clear() { everShown.clear(); if (shown.length) publish([]); },
    get: () => shown,
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
  };
}
