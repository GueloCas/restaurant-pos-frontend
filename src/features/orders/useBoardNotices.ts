import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useAuth } from '../../context/auth-context';
import { chime } from '../../lib/appChime';
import { useResource } from '../../lib/useResource';
import type { BoardOrder } from '../dashboard/model';
import { boardNotices, createNoticeList, ownActions, type BoardNotice, type NoticeList, type NoticeSpace } from './notices';
import { fetchOpenOrdersBoard } from './service';

const refreshMs: Record<NoticeSpace, number> = { caja: 15_000, salon: 20_000 };

/**
 * Vigía de avisos de un espacio (Caja o Salón). Lee el tablero por su cuenta (en vivo, con el sondeo de respaldo), compara cada
 * lectura con la anterior y entrega los avisos nuevos. La primera lectura no avisa; lo que hizo este mismo equipo, tampoco.
 */
export function useBoardNotices(space: NoticeSpace): { notices: readonly BoardNotice[]; dismiss: (id: string) => void } {
  const { profile, user } = useAuth();
  const userId = user?.id;
  const tenantId = profile?.tenant_id;
  const board = useResource(tenantId && userId ? `${tenantId}:${userId}:${space}` : null, signal => fetchOpenOrdersBoard(signal), { refreshMs: refreshMs[space], live: true });
  const [list] = useState<NoticeList>(() => createNoticeList());
  const previous = useRef<{ key: string; orders: BoardOrder[] } | null>(null);
  const key = `${tenantId}:${userId}:${space}`;

  useEffect(() => {
    const orders = board.data;
    if (!orders) return;
    // Al cambiar de sesión o de restaurante no se compara con la lectura de otro.
    const before = previous.current?.key === key ? previous.current.orders : null;
    previous.current = { key, orders };
    const fresh = list.add(boardNotices(before, orders, { space, userId }).filter(notice => !ownActions.take(notice.kind, notice.orderId)));
    if (space === 'caja' && fresh.some(notice => notice.kind !== 'opened')) chime.play();
  }, [board.data, key, list, space, userId]);

  useEffect(() => {
    return () => { list.clear(); previous.current = null; };
  }, [key, list]);

  const notices = useSyncExternalStore(list.subscribe, list.get);
  return { notices, dismiss: id => list.dismiss(id) };
}
