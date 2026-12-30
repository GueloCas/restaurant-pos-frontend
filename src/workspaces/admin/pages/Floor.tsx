import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Button, buttonClass, cardClass, Chips, EmptyState, ErrorState, figureClass, labelClass, LoadingState, Notice, PageHeader } from '../../../components/ui';
import { useAuth } from '../../../context/auth-context';
import type { BoardOrder } from '../../../features/dashboard/model';
import { fetchOpenOrdersBoard } from '../../../features/orders/service';
import { ReconcileTable } from '../../../features/tables/ReconcileTable';
import { tableMismatch, tableState } from '../../../features/tables/model';
import { fetchTables, type DiningTable } from '../../../features/tables/service';
import { TableForm } from '../../../features/tables/TableForm';
import { elapsed, money } from '../../../lib/format';
import { useResource } from '../../../lib/useResource';

const columns = 'grid grid-cols-[3.5rem_1fr] items-center gap-x-3 gap-y-1 px-pad lg:grid-cols-[3.5rem_9rem_1fr_7rem_auto]';
const stateTone = { AVAILABLE: 'neutral', OCCUPIED: 'success', BILL_REQUESTED: 'warning' } as const;

/** Gestión de mesas y zonas, con el estado en vivo. Ver un pedido abre Salón: ahí se opera. */
export function Floor() {
  const { profile } = useAuth();
  const floor = useResource(profile?.tenant_id ?? null, async (signal, tenantId) => {
    const [tables, board] = await Promise.all([fetchTables(tenantId, signal), fetchOpenOrdersBoard(signal)]);
    return { tables, board };
  }, { refreshMs: 20_000, live: true });
  const [zone, setZone] = useState('');
  const [editor, setEditor] = useState<DiningTable | 'new' | null>(null);
  const [notice, setNotice] = useState('');
  const data = floor.data;
  const orders = new Map<string, BoardOrder>(data?.board.map(order => [order.table_id, order]));
  const zones = [...new Set(data?.tables.map(table => table.zone))];
  const activeZone = zones.includes(zone) ? zone : '';
  const shown = data?.tables.filter(table => !activeZone || table.zone === activeZone) ?? [];
  const occupied = data?.tables.filter(table => table.status !== 'AVAILABLE').length ?? 0;
  const mismatched = data?.tables.filter(table => tableMismatch(table.status, orders.has(table.id))).length ?? 0;

  return <>
    <PageHeader title="Salón" description={data ? `${data.tables.length} ${data.tables.length === 1 ? 'mesa' : 'mesas'} · ${occupied} ocupadas` : 'Mesas, zonas y su estado en vivo.'}
      actions={<Button variant="primary" disabled={!data} onClick={() => setEditor('new')}>Nueva mesa</Button>} />
    <div className="flex flex-col gap-stack">
      {notice && <Notice tone="success">{notice}</Notice>}
      {mismatched > 0 && <Notice tone="info">{mismatched === 1 ? 'Una mesa tiene un estado que no coincide con sus pedidos.' : `${mismatched} mesas tienen un estado que no coincide con sus pedidos.`} Usa «Revisar y corregir estado» en su fila.</Notice>}
      {floor.error ? <ErrorState message="No pudimos cargar el salón. Revisa tu conexión." onRetry={floor.reload} />
        : !data ? <LoadingState>Cargando mesas…</LoadingState>
          : !data.tables.length ? <EmptyState title="Aún no hay mesas registradas" description="Crea la primera para empezar a tomar pedidos." action={<Button variant="primary" onClick={() => setEditor('new')}>Nueva mesa</Button>} />
            : <>
              {zones.length > 1 && <Chips label="Zona" value={activeZone} onChange={setZone} items={[{ value: '', label: 'Todas' }, ...zones.map(item => ({ value: item, label: item }))]} />}
              {zones.filter(name => shown.some(table => table.zone === name)).map(name => <section key={name} aria-label={name} className={`${cardClass} overflow-hidden`}>
                <h2 className={`m-0 border-b-2 border-foreground px-pad py-2 ${labelClass}`}>{name} · {shown.filter(table => table.zone === name).length}</h2>
                <ul className="m-0 list-none p-0">{shown.filter(table => table.zone === name).map(table => <li key={table.id} className="border-b border-border-soft py-2 last:border-b-0">
                  <TableRow table={table} order={orders.get(table.id)} onEdit={() => { setNotice(''); setEditor(table); }} onFixed={message => { setNotice(message); floor.reload(); }} />
                </li>)}</ul>
              </section>)}
            </>}
    </div>
    {editor && <TableForm table={editor === 'new' ? undefined : editor} zones={zones} onClose={() => setEditor(null)} onSaved={() => { const created = editor === 'new'; setEditor(null); setNotice(created ? 'Mesa creada.' : 'Mesa guardada.'); floor.reload(); }} />}
  </>;
}

function TableRow({ table, order, onEdit, onFixed }: { table: DiningTable; order: BoardOrder | undefined; onEdit: () => void; onFixed: (message: string) => void }) {
  const state = tableState(table.status);
  const mismatch = tableMismatch(table.status, order !== undefined);
  const lines = order ? order.items_pending + order.items_sent + order.items_served : 0;
  return <div className={`${columns} min-h-row`}>
    <span className={`${figureClass} break-words text-figure`}><span className="sr-only">Mesa </span>{table.table_number}</span>
    <span className="flex flex-wrap gap-1">
      <Badge tone={stateTone[table.status as keyof typeof stateTone] ?? 'neutral'}>{state.label}</Badge>
      {mismatch && <Badge tone="danger">No coincide</Badge>}
    </span>
    <span className="col-span-2 min-w-0 text-sm text-muted lg:col-span-1">{order
      ? <><span className="font-semibold text-foreground">{order.waiter_name ?? 'Sin mesero'}</span> · {elapsed(order.created_at)} · {lines === 0 ? 'sin productos' : `${lines} ${lines === 1 ? 'línea' : 'líneas'}`}</>
      : table.status === 'AVAILABLE' ? 'Sin pedido abierto' : 'Sin pedido abierto: revisa el estado de la mesa.'}</span>
    <span className={`${figureClass} col-span-2 text-lg lg:col-span-1 lg:text-right`}>{order ? money.format(order.total_amount) : ''}</span>
    <span className="col-span-2 flex flex-wrap gap-2 lg:col-span-1 lg:justify-end">
      {order && <Link to={`/salon/mesas/${table.id}`} aria-label={`Ver pedido de la mesa ${table.table_number}`} className={buttonClass('secondary')}>Ver pedido</Link>}
      {mismatch && <ReconcileTable tableId={table.id} className="" onSaved={onFixed} />}
      <Button disabled={table.status !== 'AVAILABLE'} onClick={onEdit} aria-label={`Editar mesa ${table.table_number}`} title={table.status === 'AVAILABLE' ? undefined : 'Disponible para editar al terminar el servicio'}>Editar</Button>
    </span>
  </div>;
}
