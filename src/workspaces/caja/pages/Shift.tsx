import { useOutletContext } from 'react-router-dom';
import { cardClass, ErrorState, LoadingState, PageHeader, StatTile } from '../../../components/ui';
import { MovementList } from '../../../features/shifts/CashMovements';
import { OpenShiftForm } from '../../../features/shifts/OpenShiftForm';
import { ShiftHistory } from '../../../features/shifts/ShiftHistory';
import { ShiftTotalsTable } from '../../../features/shifts/ShiftTotalsTable';
import { money } from '../../../lib/format';
import { useCajaShift } from '../shift';

/** Apertura, detalle y movimientos del turno, y cierres anteriores. Mover efectivo y cerrar van en la barra. */
export function Shift() {
  const { data, error, reload } = useCajaShift();
  const movements = useOutletContext<number>();
  const header = <PageHeader title="Turno" description={data?.active ? 'Detalle del turno abierto y cierres anteriores.' : 'Apertura y cierres anteriores.'} />;
  if (!data) return <>{header}{error ? <ErrorState message="No pudimos consultar el turno de caja. Revisa tu conexión." onRetry={reload} /> : <LoadingState>Consultando el turno…</LoadingState>}</>;
  const active = data.active;
  return <>
    {header}
    <div className="flex flex-col gap-stack">
      {active ? <>
        <div className="grid grid-cols-2 gap-stack sm:grid-cols-3">
          <StatTile label="Fondo inicial" value={money.format(active.opening_cash)} />
          <StatTile label="Cobrado en el turno" value={money.format(active.totals.collected)} hint="Incluye propinas" />
          <StatTile label="Efectivo esperado" value={money.format(active.totals.expected_cash)} />
        </div>
        <section aria-labelledby="by-method" className={cardClass}>
          <h2 id="by-method" className="m-0 px-pad pt-3 text-lg">Por medio de pago</h2>
          <ShiftTotalsTable totals={active.totals} />
        </section>
        <section aria-labelledby="movements" className={cardClass}>
          <h2 id="movements" className="m-0 border-b-2 border-foreground px-pad py-3 text-lg">Ingresos y retiros de efectivo</h2>
          <MovementList shiftId={active.id} version={movements} />
        </section>
      </> : <section aria-labelledby="open-shift" className={`${cardClass} max-w-md p-pad`}>
        <h2 id="open-shift" className="m-0 mb-2 text-lg">Abrir turno</h2>
        <p className="text-sm text-muted">El turno es compartido: los cobros y devoluciones de todo el equipo quedan en él.</p>
        <OpenShiftForm onOpened={reload} />
      </section>}
      <ShiftHistory history={data.history} />
    </div>
  </>;
}
