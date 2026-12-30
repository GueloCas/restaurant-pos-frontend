import { Link, useSearchParams } from 'react-router-dom';
import { Badge, buttonClass, Chips, EmptyState, ErrorState, figureClass, labelClass, LoadingState, PageHeader } from '../../../components/ui';
import { useAuth } from '../../../context/auth-context';
import type { BoardOrder } from '../../../features/dashboard/model';
import { lineCount, staleUnsent, unsentAlertMinutes, visibleOrders } from '../../../features/orders/model';
import { useChangedOrders } from '../../../features/orders/seen';
import { fetchOpenOrdersBoard } from '../../../features/orders/service';
import { elapsed, money } from '../../../lib/format';
import { hasPermission } from '../../../lib/permissions';
import { useResource } from '../../../lib/useResource';

const columns = 'grid grid-cols-[4.5rem_1fr_auto] items-center gap-x-3 gap-y-1 px-pad sm:grid-cols-[5rem_1fr_16rem_8rem]';
const openTable = '/salon/mesas?estado=libres';

export function MyTables() {
  const { profile, user } = useAuth();
  const [params, setParams] = useSearchParams();
  const board = useResource(profile?.tenant_id ?? null, signal => fetchOpenOrdersBoard(signal), { refreshMs: 20_000, live: true });
  const changed = useChangedOrders(user?.id, board.data ?? undefined);
  const supervisor = hasPermission(profile?.role, 'editOtherOrders');
  const all = supervisor && params.get('ver') === 'todas';
  const orders = visibleOrders(board.data ?? [], user?.id, all);
  const stale = staleUnsent(orders);
  const groups = [
    { title: 'Cuenta solicitada', orders: orders.filter(order => order.bill_requested) },
    { title: 'En servicio', orders: orders.filter(order => !order.bill_requested) },
  ].filter(group => group.orders.length);
  const openButton = <Link to={openTable} className={buttonClass('primary', 'lg', 'w-full sm:w-auto')}>Abrir mesa</Link>;

  return <>
    <PageHeader title="Mis mesas" description={board.data ? `${orders.length} ${orders.length === 1 ? 'pedido abierto' : 'pedidos abiertos'}` : undefined}
      actions={orders.length ? openButton : undefined} />
    {supervisor && <div className="mb-stack"><Chips label="Pedidos a mostrar" value={all ? 'todas' : 'mias'} onChange={value => setParams(value === 'todas' ? { ver: 'todas' } : {}, { replace: true })} items={[{ value: 'mias', label: 'Mías' }, { value: 'todas', label: 'Todas' }]} /></div>}
    {board.error ? <ErrorState message="No pudimos cargar los pedidos. Revisa tu conexión." onRetry={board.reload} />
      : !board.data ? <LoadingState>Cargando tus mesas…</LoadingState>
        : !orders.length ? <EmptyState title={all ? 'No hay mesas abiertas' : 'No tienes mesas abiertas'} action={openButton} />
          : <>
            {stale.length > 0 && <div role="status" className="mb-stack rounded-2xl bg-warning-soft p-pad text-warning">
              <p className="m-0 font-bold">Productos sin enviar hace más de {unsentAlertMinutes} minutos</p>
              <ul className="m-0 mt-2 flex list-none flex-wrap gap-2 p-0">{stale.map(order => <li key={order.order_id}><Link to={`/salon/mesas/${order.table_id}`} state={{ from: '/salon' }} className={buttonClass('secondary')}>Mesa {order.table_number}</Link></li>)}</ul>
            </div>}
            <div className="sm:overflow-hidden sm:rounded-2xl sm:border sm:border-border sm:bg-surface">
              <div aria-hidden="true" className={`${columns} hidden border-b-2 border-foreground py-2 sm:grid ${labelClass}`}><span>Mesa</span><span>Detalle</span><span>Estado</span><span className="text-right">Total</span></div>
              {/* Una sola lista: una fila que cambia de grupo se mueve sin volver a crearse. */}
              <ul className="m-0 flex list-none flex-col gap-2 p-0 sm:gap-0">{groups.flatMap(group => [
                <li key={group.title} className={`pt-2 sm:bg-background sm:px-pad sm:py-2 ${labelClass}`}><h2 className="m-0 text-label uppercase text-muted">{group.title} · {group.orders.length}</h2></li>,
                ...group.orders.map(order => <li key={order.order_id}><OrderRow order={order} showWaiter={all} changed={changed.has(order.order_id)} /></li>),
              ])}</ul>
            </div>
          </>}
  </>;
}

function OrderRow({ order, showWaiter, changed }: { order: BoardOrder; showWaiter: boolean; changed: boolean }) {
  const highlighted = order.bill_requested || changed;
  return <Link to={`/salon/mesas/${order.table_id}`} state={{ from: '/salon' }}
    className={`${columns} min-h-row py-3 max-sm:rounded-2xl max-sm:border sm:border-b sm:border-border-soft ${highlighted ? 'border-attention bg-warning-soft' : 'border-border bg-surface hover:bg-primary-soft'}`}>
    <span className={`${figureClass} break-words text-figure-lg`}><span className="sr-only">Mesa </span>{order.table_number}</span>
    <span className="min-w-0">
      <span className="block break-words font-semibold">{order.zone}</span>
      <span className="block text-sm text-muted">{elapsed(order.created_at)}{showWaiter && ` · ${order.waiter_name ?? 'Sin mesero'}`}</span>
    </span>
    <span className="order-last col-span-2 col-start-2 flex flex-wrap gap-2 empty:hidden sm:order-none sm:col-span-1 sm:col-start-auto">
      {changed && <Badge tone="attention">Nuevo</Badge>}
      {order.bill_requested && <Badge tone="warning">Cuenta solicitada</Badge>}
      {order.items_pending > 0 && <Badge tone="danger">{order.items_pending} por enviar</Badge>}
      {lineCount(order) === 0 && <Badge tone="danger">Sin productos</Badge>}
    </span>
    <span className={`${figureClass} text-right text-figure`}>{money.format(order.total_amount)}</span>
  </Link>;
}
