import { useState } from 'react';
import { Button, cardClass, EmptyState, ErrorState, figureClass, LoadingState } from '../../components/ui';
import { useAuth } from '../../context/auth-context';
import { dayMonthTime, money } from '../../lib/format';
import { useResource } from '../../lib/useResource';
import { methods } from '../payments/service';
import { Pager } from './Pager';
import type { DayRange } from './RangeForm';
import { SaleDetailModal } from './SaleDetailModal';
import { fetchRefunds } from './service';
import { salesError } from './model';

/** Devoluciones del rango, por la fecha en que se registraron. */
export function Refunds({ range }: { range: DayRange }) {
  const { profile } = useAuth();
  const tenantId = profile?.tenant_id ?? '';
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const result = useResource(tenantId ? `${tenantId}|${range.from}|${range.to}|${page}` : null, signal => fetchRefunds(tenantId, range.from, range.to, page, signal));
  const data = result.data;
  if (result.error) return <ErrorState message={salesError(result.error)} onRetry={result.reload} />;
  if (!data) return <LoadingState>Cargando devoluciones…</LoadingState>;
  return <div className="flex flex-col gap-stack">
    {!data.rows.length ? <EmptyState title="No hubo devoluciones en este período" />
      : <ul aria-label="Devoluciones" className={`${cardClass} m-0 list-none overflow-hidden p-0`}>{data.rows.map(refund => <li key={refund.id} className="flex min-h-row flex-wrap items-center gap-x-4 gap-y-2 border-b border-border-soft px-pad py-2 last:border-b-0">
        <div className="min-w-0 flex-1 basis-60">
          <p className="m-0 font-semibold">Mesa {refund.table_number ?? 'sin número'}{refund.zone && <span className="ml-2 text-sm font-normal text-muted">{refund.zone}</span>}</p>
          <p className="m-0 text-sm text-muted">{dayMonthTime.format(new Date(refund.created_at))} · lo registró {refund.refunded_by_name ?? 'alguien que ya no está en el equipo'}{refund.method ? ` · pago ${methods[refund.method as keyof typeof methods] ?? refund.method}` : ''}</p>
          <p className="m-0 mt-1 break-words">Motivo: {refund.reason}</p>
        </div>
        <span className={`${figureClass} text-lg`}>{money.format(refund.amount)}</span>
        {refund.order_id && <Button onClick={() => setSelected(refund.order_id)} aria-label={`Ver pedido de la mesa ${refund.table_number ?? 'sin número'}`}>Ver pedido</Button>}
      </li>)}</ul>}
    <Pager count={data.count} page={page} noun={['devolución', 'devoluciones']} onPage={setPage} />
    {selected && <SaleDetailModal key={selected} orderId={selected} onClose={() => setSelected(null)} onRefunded={result.reload} />}
  </div>;
}
