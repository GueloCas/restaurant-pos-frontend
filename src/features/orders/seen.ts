// Marca "cambió y nadie lo abrió" de los tableros (docs/DESIGN.md). Es solo un recordatorio de este equipo.
import { useEffect } from 'react';
import type { BoardOrder } from '../dashboard/model';
import { changedOrders, nextSeen, orderSignature, type SeenOrders } from './model';

const key = (userId: string) => `pos:seen-orders:${userId}`;

function read(userId: string): SeenOrders | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key(userId)) ?? 'null');
    return typeof value === 'object' && value !== null ? value as SeenOrders : null;
  } catch { return null; }
}
function write(userId: string, seen: SeenOrders) {
  try { localStorage.setItem(key(userId), JSON.stringify(seen)); } catch { /* Sin almacenamiento no hay marcas. */ }
}

/** Ids de los pedidos del tablero que cambiaron desde la última vez que se abrieron. */
export function useChangedOrders(userId: string | undefined, board: BoardOrder[] | undefined): Set<string> {
  useEffect(() => {
    if (userId && board) write(userId, nextSeen(board, read(userId)));
  }, [userId, board]);
  return userId && board ? changedOrders(board, read(userId)) : new Set();
}

/** El pedido que se está mirando queda visto. */
export function useMarkOrderSeen(userId: string | undefined, order: BoardOrder | null) {
  useEffect(() => {
    if (!userId || !order) return;
    const seen = read(userId);
    if (seen) write(userId, { ...seen, [order.order_id]: orderSignature(order) });
  }, [userId, order]);
}
