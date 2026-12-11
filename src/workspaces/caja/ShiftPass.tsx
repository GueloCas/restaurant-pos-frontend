import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Button, buttonClass, figureClass, labelClass } from '../../components/ui';
import { MovementModal } from '../../features/shifts/CashMovements';
import { CloseShiftModal } from '../../features/shifts/CloseShiftModal';
import { dayMonthTime, longDate, money, time } from '../../lib/format';
import { useCajaShift } from './shift';

function Segment({ label, children }: { label: string; children: ReactNode }) {
  return <div className="min-w-0 border-r-2 border-dotted border-border pr-3 last-of-type:border-r-0 md:pr-5">
    <p className={`m-0 ${labelClass}`}>{label}</p>
    <p className={`${figureClass} m-0 truncate text-lg md:text-figure`}>{children}</p>
  </div>;
}

/** El pase del turno (docs/DESIGN.md): apertura, responsable, efectivo esperado y acciones. */
export function ShiftPass({ onMovement }: { onMovement: () => void }) {
  const { data, error, reload } = useCajaShift();
  const [modal, setModal] = useState<'movement' | 'close' | null>(null);
  if (!data) return <div className="flex flex-1 flex-wrap items-center gap-3">
    {error ? <><p role="alert" className="m-0 text-sm text-danger">No pudimos consultar el turno.</p><Button onClick={reload}>Reintentar</Button></> : <p role="status" className="m-0 text-sm text-muted">Consultando turno…</p>}
  </div>;
  const active = data.active;
  if (!active) return <div className="flex flex-1 flex-wrap items-center gap-3">
    <Badge tone="danger">Sin turno abierto</Badge>
    <Link to="/caja/turno" className={buttonClass('ghost')}>Abrir turno</Link>
  </div>;
  const opened = new Date(active.created_at);
  const sameDay = longDate.format(opened) === longDate.format(new Date());
  const done = () => { setModal(null); onMovement(); reload(); };
  return <div className="flex flex-1 flex-wrap items-center justify-between gap-x-5 gap-y-2">
    <div className="grid w-full grid-cols-3 gap-3 sm:flex sm:w-auto sm:flex-wrap md:gap-5">
      <Segment label="Turno desde">{sameDay ? time.format(opened) : dayMonthTime.format(opened)}</Segment>
      <Segment label="Abierto por">{active.opened_by_name}</Segment>
      <Segment label="Efectivo esperado">{money.format(active.totals.expected_cash)}</Segment>
    </div>
    <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
      <Button onClick={() => setModal('movement')}>Movimiento</Button>
      <Button onClick={() => setModal('close')}>Cerrar turno</Button>
    </div>
    {modal === 'movement' && <MovementModal shiftId={active.id} expected={active.totals.expected_cash} onClose={() => setModal(null)} onSaved={done} />}
    {modal === 'close' && <CloseShiftModal shift={active} openOrders={data.open_orders} onClose={() => setModal(null)} onSaved={done} />}
  </div>;
}
