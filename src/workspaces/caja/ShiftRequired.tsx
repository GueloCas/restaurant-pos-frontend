import { Outlet, useLocation } from 'react-router-dom';
import { cardClass, ErrorState, LoadingState } from '../../components/ui';
import { OpenShiftForm } from '../../features/shifts/OpenShiftForm';
import { useCajaShift } from './shift';

/** Cobrar exige un turno abierto: sin él, la cola y el cobro piden abrirlo. */
export function ShiftRequired() {
  const { data, error, reload } = useCajaShift();
  const checkout = useLocation().pathname.startsWith('/caja/cobro');
  if (!data) return error ? <ErrorState message="No pudimos consultar el turno de caja. Revisa tu conexión." onRetry={reload} /> : <LoadingState>Consultando el turno…</LoadingState>;
  if (data.active) return <Outlet />;
  return <section aria-labelledby="open-shift" className={`${cardClass} mx-auto max-w-md p-pad`}>
    <h1 id="open-shift" className="m-0 mb-2 text-title">Abre el turno para cobrar</h1>
    <p className="text-muted">{checkout ? 'No hay un turno abierto. Ábrelo para ver y cobrar este pedido.' : 'No hay un turno abierto. Ventas y Agotados siguen disponibles.'}</p>
    <OpenShiftForm onOpened={reload} />
  </section>;
}
