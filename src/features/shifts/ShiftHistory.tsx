import { useState } from 'react';
import { Modal } from '../../components/Modal';
import { Badge, Button, cardClass, figureClass } from '../../components/ui';
import { dateTime, money } from '../../lib/format';
import { MovementList } from './CashMovements';
import { differenceLabel } from './model';
import type { CashShift } from './service';
import { ShiftTotalsTable } from './ShiftTotalsTable';

/** Últimos cierres de caja (los que devuelve cash_shift_state). */
export function ShiftHistory({ history }: { history: CashShift[] }) {
  const [selected, setSelected] = useState<CashShift | null>(null);
  return <section aria-labelledby="shift-history" className={cardClass}>
    <h2 id="shift-history" className="m-0 border-b-2 border-foreground px-pad py-3 text-lg">Últimos 20 cierres</h2>
    {history.length ? <ul className="m-0 list-none divide-y divide-border-soft p-0">{history.map(shift => <li key={shift.id} className="flex min-h-row flex-wrap items-center justify-between gap-3 px-pad py-3">
      <div className="min-w-0">
        <p className="m-0 font-semibold">{dateTime.format(new Date(shift.closed_at!))} · {shift.closed_by_name}</p>
        <p className="m-0 text-sm text-muted">Contado {money.format(shift.counted_cash!)}</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {shift.difference !== 0 ? <Badge tone="warning">{differenceLabel(shift.difference!)} {money.format(Math.abs(shift.difference!))}</Badge> : <Badge tone="neutral">Cuadrada</Badge>}
        <Button onClick={() => setSelected(shift)} aria-label={`Ver cierre del ${dateTime.format(new Date(shift.closed_at!))}`}>Ver cierre</Button>
      </div>
    </li>)}</ul> : <p className="m-0 p-pad text-sm text-muted">Todavía no hay cierres guardados.</p>}
    <p className="m-0 border-t border-border-soft px-pad py-3 text-sm text-muted">Los cobros anteriores a los turnos conservan su historial y no se asignan a ninguno.</p>
    {selected && <Modal title="Cierre de caja" onClose={() => setSelected(null)}>
      <p className="m-0 text-sm text-muted">Apertura: {dateTime.format(new Date(selected.created_at))} · {selected.opened_by_name}</p>
      <p className="m-0 text-sm text-muted">Cierre: {dateTime.format(new Date(selected.closed_at!))} · {selected.closed_by_name}</p>
      <dl className="my-4 flex flex-col gap-2">{([['Fondo inicial', selected.opening_cash], ['Efectivo esperado', selected.expected_cash], ['Efectivo contado', selected.counted_cash], ['Diferencia', selected.difference]] as const).map(([label, amount]) => <div key={label} className="flex justify-between gap-4"><dt>{label}</dt><dd className={`${figureClass} m-0`}>{money.format(Number(amount))}</dd></div>)}</dl>
      {selected.notes && <p className="mb-4 whitespace-pre-wrap break-words">Observaciones: {selected.notes}</p>}
      <div className="-mx-6 sm:-mx-8">
        {selected.closing_totals && <ShiftTotalsTable totals={selected.closing_totals} />}
        <h3 className="m-0 border-t border-border px-pad pt-3 text-base">Ingresos y retiros</h3>
        <MovementList shiftId={selected.id} />
      </div>
    </Modal>}
  </section>;
}
