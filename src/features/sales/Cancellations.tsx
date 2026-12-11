import { useState } from 'react';
import { cardClass, EmptyState, ErrorState, figureClass, LoadingState } from '../../components/ui';
import { useAuth } from '../../context/auth-context';
import { dayMonthTime, money } from '../../lib/format';
import { useResource } from '../../lib/useResource';
import { Pager } from './Pager';
import type { DayRange } from './RangeForm';
import { fetchCancellations } from './service';
import { salesError } from './model';

/** Pedidos anulados del rango, con motivo, quién y cuándo. */
export function Cancellations({ range }: { range: DayRange }) {
  const { profile } = useAuth();
  const tenantId = profile?.tenant_id ?? '';
  const [page, setPage] = useState(0);
  const result = useResource(tenantId ? `${tenantId}|${range.from}|${range.to}|${page}` : null, signal => fetchCancellations(tenantId, range.from, range.to, page, signal));
  const data = result.data;
  if (result.error) return <ErrorState message={salesError(result.error)} onRetry={result.reload} />;
  if (!data) return <LoadingState>Cargando anulaciones…</LoadingState>;
  return <div className="flex flex-col gap-stack">
    {!data.rows.length ? <EmptyState title="No hubo anulaciones en este período" />
      : <ul aria-label="Pedidos anulados" className={`${cardClass} m-0 list-none overflow-hidden p-0`}>{data.rows.map(order => <li key={order.id} className="flex min-h-row flex-wrap items-center gap-x-4 gap-y-2 border-b border-border-soft px-pad py-2 last:border-b-0">
        <div className="min-w-0 flex-1 basis-60">
          <p className="m-0 font-semibold">Mesa {order.table_number ?? 'sin número'}{order.zone && <span className="ml-2 text-sm font-normal text-muted">{order.zone}</span>}</p>
          <p className="m-0 text-sm text-muted">{dayMonthTime.format(new Date(order.cancelled_at))} · anuló {order.cancelled_by_name ?? 'alguien que ya no está en el equipo'}</p>
          <p className="m-0 mt-1 break-words">Motivo: {order.reason || 'sin motivo registrado'}</p>
        </div>
        <span className={`${figureClass} text-lg`} title="Consumo del pedido al anularlo">{money.format(order.subtotal)}</span>
      </li>)}</ul>}
    <Pager count={data.count} page={page} noun={['anulación', 'anulaciones']} onPage={setPage} />
  </div>;
}
