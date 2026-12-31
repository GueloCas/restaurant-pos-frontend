import { Link } from 'react-router-dom';
import { Badge, buttonClass, Notice, Switch, EmptyState, ErrorState, figureClass, labelClass, LoadingState, PageHeader } from '../../../components/ui';
import { useAuth } from '../../../context/auth-context';
import type { BoardOrder } from '../../../features/dashboard/model';
import { useChangedOrders } from '../../../features/orders/seen';
import { fetchOpenOrdersBoard } from '../../../features/orders/service';
import { OrderPrint } from '../../../features/printing/OrderPrint';
import { chargeBlocker, chargeBlockerLabels, waitStart } from '../../../features/payments/model';
import { elapsed, money, time } from '../../../lib/format';
import { chime } from '../../../lib/appChime';
import { useChime } from '../../../lib/useChime';
import { useResource } from '../../../lib/useResource';

const columns = 'grid grid-cols-[4.5rem_1fr_auto] items-center gap-x-3 gap-y-2 px-pad xl:grid-cols-[4.5rem_1fr_8rem_11rem_7rem_18rem]';
const wait = (from: string) => elapsed(from).replace(/^hace /, '');

export function Queue() {
  const { profile, user } = useAuth();
  const board = useResource(profile?.tenant_id ?? null, signal => fetchOpenOrdersBoard(signal), { refreshMs: 15_000, live: true });
  const changed = useChangedOrders(user?.id, board.data ?? undefined);
  const orders = board.data ?? [];
  // La base ya entrega primero las cuentas pedidas, por tiempo de espera; después, por antigüedad.
  const groups = [
    { title: 'Cuenta solicitada', orders: orders.filter(order => order.bill_requested) },
    { title: 'En servicio', orders: orders.filter(order => !order.bill_requested) },
  ];
  const waiting = groups[0].orders.length;

  return <>
    <PageHeader title="Cola de cobros" description={board.data ? `${waiting} ${waiting === 1 ? 'cuenta pedida' : 'cuentas pedidas'} · ${orders.length} ${orders.length === 1 ? 'pedido abierto' : 'pedidos abiertos'}` : undefined} />
    <SoundSwitch />
    {board.error ? <ErrorState message="No pudimos cargar los pedidos. Revisa tu conexión." onRetry={board.reload} />
      : !board.data ? <LoadingState>Cargando la cola…</LoadingState>
        : !orders.length ? <EmptyState title="No hay cuentas por cobrar" description="Los pedidos abiertos aparecerán aquí." />
          : <div className="xl:overflow-hidden xl:rounded-2xl xl:border xl:border-border xl:bg-surface">
            <div aria-hidden="true" className={`${columns} hidden border-b-2 border-foreground py-2 xl:grid ${labelClass}`}><span>Mesa</span><span>Detalle</span><span>Espera</span><span>Estado</span><span className="text-right">Total</span><span /></div>
            {/* Una sola lista: una fila que cambia de grupo se mueve sin volver a crearse. */}
            <ul className="m-0 flex list-none flex-col gap-2 p-0 xl:gap-0">{groups.flatMap(group => group.orders.length ? [
              <li key={group.title} className="pt-2 xl:bg-background xl:px-pad xl:py-2"><h2 className="m-0 text-label uppercase text-muted">{group.title} · {group.orders.length}</h2></li>,
              ...group.orders.map(order => <li key={order.order_id}><QueueRow order={order} changed={changed.has(order.order_id)} /></li>),
            ] : [])}</ul>
          </div>}
  </>;
}

/** Sonido de aviso: viene apagado y se activa aquí; se recuerda en este equipo. */
function SoundSwitch() {
  const { enabled, blocked } = useChime();
  return <div className="mb-stack flex flex-wrap items-center gap-x-4 gap-y-2">
    <span className="text-sm text-muted">Sonido cuando llega una comanda o piden una cuenta</span>
    <Switch checked={enabled} label="Sonido de avisos" onText="Activado" offText="Apagado" onChange={() => { if (enabled) chime.disable(); else void chime.enable(); }} />
    {enabled && blocked && <Notice tone="warning" className="basis-full">El navegador bloqueó el sonido. Toca la pantalla en cualquier parte para activarlo.</Notice>}
  </div>;
}

function QueueRow({ order, changed }: { order: BoardOrder; changed: boolean }) {
  const blocker = chargeBlocker(order, order.subtotal);
  const { from, sinceBill } = waitStart(order);
  const highlighted = order.bill_requested || changed;
  const hasLines = order.items_pending + order.items_sent + order.items_served > 0;
  return <div className={`${columns} min-h-row py-3 max-xl:rounded-2xl max-xl:border xl:border-b xl:border-border-soft ${highlighted ? 'border-attention bg-warning-soft' : 'border-border bg-surface'}`}>
    <span className={`${figureClass} break-words text-figure-lg`}><span className="sr-only">Mesa </span>{order.table_number}</span>
    <span className="min-w-0">
      <span className="block break-words font-semibold">{order.zone}</span>
      <span className="block break-words text-sm text-muted">{order.waiter_name ?? 'Sin mesero'}</span>
    </span>
    <span className="order-1 col-span-3 flex flex-wrap items-baseline gap-x-2 xl:order-none xl:col-span-1 xl:block">
      <span className={`${figureClass} ${order.bill_requested ? 'text-figure text-state-bill' : 'text-lg'}`}>{wait(from)}</span>
      <span className="text-sm text-muted xl:block">{sinceBill ? `pidió a las ${time.format(new Date(from))}` : 'desde que se abrió'}</span>
    </span>
    <span className="order-2 col-span-3 flex flex-wrap gap-2 empty:hidden xl:order-none xl:col-span-1 xl:empty:block">
      {changed && <Badge tone="attention">Nuevo</Badge>}
      {order.bill_requested && <Badge tone="warning">Cuenta solicitada</Badge>}
      {blocker && <Badge tone="danger">{chargeBlockerLabels[blocker]}</Badge>}
    </span>
    <span className={`${figureClass} text-right text-figure`}>{money.format(order.total_amount)}</span>
    <span className="order-3 col-span-3 flex flex-wrap gap-2 xl:order-none xl:col-span-1 xl:flex-nowrap">
      {hasLines && <OrderPrint orderId={order.order_id} label="Imprimir cuenta" className={buttonClass('secondary', 'lg', 'flex-1 whitespace-nowrap')} />}
      {/* El verde es solo para lo que se puede cobrar; lo demás se revisa. */}
      <Link to={`/caja/cobro/${order.order_id}`} aria-label={`${blocker ? 'Revisar' : 'Cobrar'} mesa ${order.table_number}`} className={buttonClass(blocker ? 'secondary' : 'go', 'lg', 'flex-1')}>{blocker ? 'Revisar' : 'Cobrar'}</Link>
    </span>
  </div>;
}
