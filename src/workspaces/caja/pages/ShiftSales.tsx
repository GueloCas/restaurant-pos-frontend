import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Button, buttonClass, cardClass, EmptyState, ErrorState, figureClass, LoadingState, PageHeader, StatTile } from '../../../components/ui';
import { useAuth } from '../../../context/auth-context';
import { methods } from '../../../features/payments/service';
import { SaleDetailModal } from '../../../features/sales/SaleDetailModal';
import { fetchShiftSales } from '../../../features/shifts/service';
import { money, time } from '../../../lib/format';
import { useResource } from '../../../lib/useResource';
import { useCajaShift } from '../shift';

export function ShiftSales() {
  const { profile } = useAuth();
  const shift = useCajaShift();
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const tenantId = profile?.tenant_id;
  const active = shift.data?.active ?? null;
  const sales = useResource(tenantId && active ? `${active.id}:${page}` : null, signal => fetchShiftSales(tenantId!, active!.id, page, signal), { refreshMs: 30_000 });
  const header = <PageHeader title="Ventas del turno" description="Cada fila es un cobro del turno abierto." />;
  if (!shift.data) return <>{header}{shift.error ? <ErrorState message="No pudimos consultar el turno de caja." onRetry={shift.reload} /> : <LoadingState>Consultando el turno…</LoadingState>}</>;
  if (!active) return <>{header}<EmptyState title="No hay un turno abierto" description="Los cobros aparecerán aquí cuando abras el turno. Los cierres anteriores están en Turno." action={<Link to="/caja/turno" className={buttonClass('primary')}>Ir a Turno</Link>} /></>;
  const data = sales.data;
  return <>
    {header}
    <div className="mb-stack grid grid-cols-2 gap-stack sm:grid-cols-3">
      <StatTile label="Cobrado" value={money.format(active.totals.collected)} hint="Incluye propinas" />
      <StatTile label="Propinas" value={money.format(active.totals.tips)} />
      <StatTile label="Devuelto" value={money.format(active.totals.refunded)} hint="Devoluciones registradas en este turno" />
    </div>
    {sales.error ? <ErrorState message="No pudimos cargar los cobros del turno." onRetry={sales.reload} />
      : !data ? <LoadingState>Cargando cobros…</LoadingState>
        : !data.rows.length ? <EmptyState title="Todavía no hay cobros en este turno" />
          : <>
            <ul aria-label="Cobros del turno" className={`${cardClass} m-0 list-none divide-y divide-border-soft p-0`}>{data.rows.map(sale => <li key={sale.id} className="grid min-h-row grid-cols-[4.5rem_1fr_auto] items-center gap-x-3 gap-y-2 px-pad py-3 sm:grid-cols-[4.5rem_1fr_8rem_auto]">
              <span className={`${figureClass} break-words text-figure-lg`}><span className="sr-only">Mesa </span>{sale.table_number ?? '—'}</span>
              <span className="min-w-0">
                <span className="block font-semibold">{methods[sale.payment_method as keyof typeof methods] ?? sale.payment_method}</span>
                <span className="block text-sm text-muted">{[sale.zone, sale.created_at && time.format(new Date(sale.created_at))].filter(Boolean).join(' · ')}</span>
                {sale.status === 'REFUNDED' && <Badge tone="warning">Devuelto</Badge>}
              </span>
              <span className={`${figureClass} text-right text-figure ${sale.status === 'REFUNDED' ? 'text-muted' : ''}`}>{money.format(sale.amount)}</span>
              <Button onClick={() => setSelected(sale.order_id)} aria-label={`Ver detalle del cobro de la mesa ${sale.table_number ?? 'sin número'} por ${money.format(sale.amount)}`} className="col-span-3 sm:col-span-1">Ver detalle</Button>
            </li>)}</ul>
            <div className="mt-stack flex flex-wrap items-center justify-between gap-3">
              <p className="m-0 text-sm text-muted">{data.count} {data.count === 1 ? 'cobro' : 'cobros'}{data.count > 20 && ` · Página ${page + 1} de ${Math.ceil(data.count / 20)}`}</p>
              {data.count > 20 && <div className="flex gap-3"><Button disabled={page === 0} onClick={() => setPage(page - 1)}>Anterior</Button><Button disabled={(page + 1) * 20 >= data.count} onClick={() => setPage(page + 1)}>Siguiente</Button></div>}
            </div>
          </>}
    {selected && <SaleDetailModal key={selected} orderId={selected} onClose={() => setSelected(null)} onRefunded={() => { sales.reload(); shift.reload(); }} />}
  </>;
}
