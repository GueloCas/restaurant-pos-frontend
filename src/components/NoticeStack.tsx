import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { X } from 'lucide-react';
import type { BoardNotice } from '../features/orders/notices';
import { buttonClass } from './ui';

/** Cuánto dura un aviso en pantalla si nadie lo cierra. */
export const noticeSeconds = 12;

function NoticeItem({ notice, space, onDismiss }: { notice: BoardNotice; space: 'caja' | 'salon'; onDismiss: () => void }) {
  // El temporizador no se reinicia cuando la pantalla se vuelve a dibujar.
  const dismiss = useRef(onDismiss);
  useEffect(() => { dismiss.current = onDismiss; });
  useEffect(() => {
    const timer = setTimeout(() => dismiss.current(), noticeSeconds * 1000);
    return () => clearTimeout(timer);
  }, []);
  const bill = notice.kind === 'bill';
  const action = space === 'salon' ? { to: `/salon/mesas/${notice.tableId}`, label: 'Ver mesa', variant: 'secondary' as const }
    : bill ? { to: `/caja/cobro/${notice.orderId}`, label: 'Cobrar', variant: 'go' as const }
      : notice.kind === 'sent' ? { to: '/caja/comandas', label: 'Imprimir', variant: 'secondary' as const }
        : { to: `/caja/cobro/${notice.orderId}`, label: 'Ver pedido', variant: 'secondary' as const };
  // En el celular se ve solo el aviso más nuevo (el último de la lista): al cerrarlo aparece el siguiente. Así la franja no tapa la lista.
  return <li className={`flex min-h-control items-center gap-2 rounded-2xl border p-2 pl-4 max-md:not-last:hidden ${bill ? 'border-attention bg-warning-soft text-warning' : 'border-border bg-info-soft text-info'}`}>
    <span className="min-w-0 flex-1 break-words font-semibold">{notice.text}</span>
    <Link to={action.to} className={buttonClass(action.variant, 'md', 'shrink-0')}>{action.label}{bill && <span className="sr-only"> mesa</span>}</Link>
    <button type="button" onClick={onDismiss} aria-label="Cerrar aviso" className="grid min-h-control min-w-control shrink-0 cursor-pointer place-items-center rounded-lg text-current hover:bg-surface/60"><X aria-hidden="true" className="size-5" /></button>
  </li>;
}

/**
 * Avisos de un espacio, en la franja pegada al borde inferior (la misma de la barra de navegación y de la bandeja de
 * pendientes): quedan en el flujo de la página, así que nunca tapan la navegación ni los botones de acción, que se alcanzan
 * desplazando. En el celular se muestra un solo aviso a la vez, para ocupar poco alto. El contenedor `role="status"` existe
 * siempre, para que el lector de pantalla anuncie lo que entra.
 */
export function NoticeStack({ notices, space, onDismiss }: { notices: readonly BoardNotice[]; space: 'caja' | 'salon'; onDismiss: (id: string) => void }) {
  return <div role="status" aria-label="Avisos" className="empty:hidden">
    {notices.length > 0 && <ul className="m-0 mx-auto flex max-w-lg list-none flex-col gap-2 p-pad pb-2 md:mr-0 md:ml-auto md:w-96">
      {notices.length > 1 && <li className="w-fit rounded-lg bg-surface px-3 py-1 text-sm text-muted md:hidden">{notices.length - 1} {notices.length === 2 ? 'aviso anterior' : 'avisos anteriores'}</li>}
      {notices.map(notice => <NoticeItem key={notice.id} notice={notice} space={space} onDismiss={() => onDismiss(notice.id)} />)}
    </ul>}
  </div>;
}
