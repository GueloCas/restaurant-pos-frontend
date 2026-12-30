import { useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Modal } from '../../../components/Modal';
import { Badge, Button, Chips, EmptyState, ErrorState, figureClass, labelClass, LoadingState, PageHeader } from '../../../components/ui';
import { useAuth } from '../../../context/auth-context';
import type { BoardOrder } from '../../../features/dashboard/model';
import { orderError } from '../../../features/orders/model';
import { useChangedOrders } from '../../../features/orders/seen';
import { fetchOpenOrdersBoard, openTableOrder } from '../../../features/orders/service';
import { tableState } from '../../../features/tables/model';
import { fetchTables, type DiningTable } from '../../../features/tables/service';
import { money } from '../../../lib/format';
import { hasPermission } from '../../../lib/permissions';
import { useResource } from '../../../lib/useResource';

const cell = 'flex h-full min-h-28 w-full flex-col items-start gap-1 rounded-2xl p-3 text-left';

export function Floor() {
  const { profile, user } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const floor = useResource(profile?.tenant_id ?? null, async (signal, tenantId) => {
    const [tables, board] = await Promise.all([fetchTables(tenantId, signal), fetchOpenOrdersBoard(signal)]);
    return { tables, board };
  }, { refreshMs: 20_000, live: true });
  const changed = useChangedOrders(user?.id, floor.data?.board);
  const [zone, setZone] = useState('');
  const [selected, setSelected] = useState<DiningTable | null>(null);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState('');
  const busy = useRef(false);
  const onlyFree = params.get('estado') === 'libres';
  const canOpen = hasPermission(profile?.role, 'createOrders');

  const open = async () => {
    if (!selected || busy.current) return;
    busy.current = true; setOpening(true); setError('');
    try { await openTableOrder(selected.id); void navigate(`/salon/mesas/${selected.id}`); }
    catch (failure) { setError(orderError('open', failure)); floor.reload(); }
    finally { busy.current = false; setOpening(false); }
  };

  const data = floor.data;
  const orders = new Map(data?.board.map(order => [order.table_id, order]));
  const isFree = (table: DiningTable) => table.status === 'AVAILABLE' && !orders.has(table.id);
  const zones = [...new Set(data?.tables.map(table => table.zone))];
  const activeZone = zones.includes(zone) ? zone : '';
  const shown = data?.tables.filter(table => (!activeZone || table.zone === activeZone) && (!onlyFree || isFree(table))) ?? [];
  const free = data?.tables.filter(isFree).length ?? 0;

  return <>
    <PageHeader title="Salón" description={data ? `${free} de ${data.tables.length} mesas libres` : undefined} />
    {floor.error ? <ErrorState message="No pudimos cargar el salón. Revisa tu conexión." onRetry={floor.reload} />
      : !data ? <LoadingState>Cargando mesas…</LoadingState>
        : !data.tables.length ? <EmptyState title="Aún no hay mesas registradas" description="Aparecerán cuando administración configure el salón." />
          : <div className="flex flex-col gap-stack">
            <Chips label="Zona" value={activeZone} onChange={setZone} items={[{ value: '', label: 'Todas' }, ...zones.map(item => ({ value: item, label: item }))]} />
            <Chips label="Estado" value={onlyFree ? 'libres' : ''} onChange={value => setParams(value ? { estado: value } : {}, { replace: true })} items={[{ value: '', label: 'Todos los estados' }, { value: 'libres', label: 'Solo libres' }]} />
            {!shown.length && <EmptyState title="No hay mesas libres aquí" description="Prueba con otra zona o muestra todos los estados." />}
            {zones.filter(name => shown.some(table => table.zone === name)).map(name => <section key={name} aria-label={name}>
              <h2 className={`m-0 mb-2 ${labelClass}`}>{name}</h2>
              <ul className="m-0 grid list-none grid-cols-2 gap-2 p-0 sm:grid-cols-3 lg:grid-cols-5">{shown.filter(table => table.zone === name).map(table => {
                const order = orders.get(table.id);
                return <li key={table.id}>{isFree(table)
                  ? <button type="button" disabled={!canOpen} onClick={() => { setError(''); setSelected(table); }} className={`${cell} cursor-pointer border border-dashed border-field bg-surface hover:border-foreground`}><TableCell table={table} /></button>
                  : <Link to={`/salon/mesas/${table.id}`} className={`${cell} ${table.status === 'BILL_REQUESTED' || (order && changed.has(order.order_id)) ? 'bg-warning-soft' : 'bg-surface'} ${order && order.waiter_id === user?.id ? 'border-2 border-foreground' : 'border border-border'}`}>
                    <TableCell table={table} order={order} own={order?.waiter_id === user?.id} changed={order ? changed.has(order.order_id) : false} />
                  </Link>}</li>;
              })}</ul>
            </section>)}
          </div>}
    {selected && <Modal title={`Abrir pedido en mesa ${selected.table_number}`} busy={opening} onClose={() => setSelected(null)}>
      <p className="mt-0 text-muted">{selected.zone}. La mesa quedará a tu cargo.</p>
      {error && <p role="alert" className="rounded-lg bg-danger-soft p-3 text-sm text-danger">{error}</p>}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button disabled={opening} onClick={() => setSelected(null)}>Cancelar</Button>
        <Button variant="primary" size="lg" disabled={opening} onClick={open}>{opening ? 'Abriendo…' : 'Abrir pedido'}</Button>
      </div>
    </Modal>}
  </>;
}

function TableCell({ table, order, own = false, changed = false }: { table: DiningTable; order?: BoardOrder; own?: boolean; changed?: boolean }) {
  // Un pedido abierto manda sobre un estado de mesa desactualizado.
  const status = order && table.status === 'AVAILABLE' ? 'OCCUPIED' : table.status;
  const tone = status === 'BILL_REQUESTED' ? 'warning' : status === 'OCCUPIED' ? 'success' : 'neutral';
  return <>
    <span className="flex w-full items-start justify-between gap-2">
      <span className={`${figureClass} break-all text-figure-lg`}><span className="sr-only">Mesa </span>{table.table_number}</span>
      {changed ? <Badge tone="attention">Nuevo</Badge> : own && <span className="text-label uppercase">Tuya</span>}
    </span>
    <Badge tone={tone}>{tableState(status).label}</Badge>
    {order && <>
      <span className="w-full truncate text-sm text-muted">{order.waiter_name ?? 'Sin mesero'}</span>
      <span className={`${figureClass} text-lg`}>{money.format(order.total_amount)}</span>
    </>}
  </>;
}
