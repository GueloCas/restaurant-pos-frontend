import { useState } from 'react';
import { Badge, Button, cardClass, EmptyState, ErrorState, figureClass, LoadingState, StatTile } from '../../components/ui';
import { dateTime, money } from '../../lib/format';
import { useResource } from '../../lib/useResource';
import { methods } from '../payments/service';
import { Pager } from './Pager';
import type { DayRange } from './RangeForm';
import { SaleDetailModal } from './SaleDetailModal';
import { fetchSales } from './service';
import { salesError } from './model';

const method = (value: string) => methods[value as keyof typeof methods] ?? value;

/** Cobros del rango, con devoluciones. Quien lo monta le da `key` para volver a la página 1 al cambiar el rango. */
export function SalesPage({ range }: { range: DayRange }) {
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const sales = useResource(`${range.from}|${range.to}|${page}`, signal => fetchSales(range.from, range.to, page, signal));
  const data = sales.data;
  if (sales.error) return <ErrorState message={salesError(sales.error)} onRetry={sales.reload} />;
  if (!data) return <LoadingState>Cargando cobros…</LoadingState>;
  return <div className="flex flex-col gap-stack">
    <div className="grid grid-cols-1 gap-stack sm:grid-cols-3">
      <StatTile label="Cobrado" value={money.format(data.collected)} hint="Con propinas, sin lo devuelto" />
      <StatTile label="Propinas" value={money.format(data.tips)} hint="Sin las devueltas" />
      <StatTile label="Devuelto" value={money.format(data.refunded)} hint="Pagos devueltos" />
    </div>
    <p className="m-0 text-sm text-muted">Cobros por fecha de pago, en horario de Chile. Las devoluciones se agrupan por la fecha del pago original. Los totales abarcan todo el período.</p>
    {!data.rows.length ? <EmptyState title="No hay cobros en este período" />
      : <ul aria-label="Cobros del período" className={`${cardClass} m-0 list-none overflow-hidden p-0`}>{data.rows.map(sale => <li key={sale.id} className="flex min-h-row flex-wrap items-center gap-x-4 gap-y-2 border-b border-border-soft px-pad py-2 last:border-b-0">
        <div className="min-w-0 flex-1 basis-52">
          <p className="m-0 font-semibold">Mesa {sale.table_number ?? 'sin número'}{sale.zone && <span className="ml-2 text-sm font-normal text-muted">{sale.zone}</span>}</p>
          <p className="m-0 text-sm text-muted">{dateTime.format(new Date(sale.created_at))} · {method(sale.payment_method)} · pago {sale.id.slice(0, 8)}</p>
        </div>
        <Badge tone={sale.status === 'REFUNDED' ? 'warning' : 'neutral'}>{sale.status === 'REFUNDED' ? 'Devuelto' : 'Completado'}</Badge>
        <span className={`${figureClass} text-lg`}>{money.format(sale.amount)}</span>
        <Button onClick={() => setSelected(sale.order_id)} aria-label={`Ver pedido de la mesa ${sale.table_number ?? 'sin número'}, ${money.format(sale.amount)}`}>Ver pedido</Button>
      </li>)}</ul>}
    <Pager count={data.count} page={page} noun={['pago', 'pagos']} onPage={setPage} />
    {selected && <SaleDetailModal key={selected} orderId={selected} onClose={() => setSelected(null)} onRefunded={sales.reload} />}
  </div>;
}
