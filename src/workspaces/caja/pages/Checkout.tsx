// Relleno hasta la fase 4: el cobro sigue siendo el detalle de la mesa, pero sin salir de Caja.
import { Link, useParams } from 'react-router-dom';
import { buttonClass, EmptyState, ErrorState, LoadingState } from '../../../components/ui';
import { useAuth } from '../../../context/auth-context';
import { fetchOrderTableId } from '../../../features/payments/service';
import { TableDetailPage } from '../../../features/tables/TableDetailPage';
import { useResource } from '../../../lib/useResource';

export function Checkout() {
  const { orderId = '' } = useParams();
  const { profile } = useAuth();
  const tenantId = profile?.tenant_id;
  const order = useResource(tenantId ? orderId : null, (signal, id) => fetchOrderTableId(tenantId!, id, signal));
  if (order.loading) return <LoadingState>Buscando el pedido…</LoadingState>;
  if (order.error) return <ErrorState message="No pudimos consultar este pedido. Revisa tu conexión e inténtalo nuevamente." onRetry={order.reload} />;
  if (!order.data) return <EmptyState title="Pedido no encontrado" description="El pedido no existe o no pertenece a tu restaurante." action={<Link to="/caja" className={buttonClass('primary')}>Volver a la caja</Link>} />;
  return <TableDetailPage tableId={order.data} back={{ to: '/caja', label: '← Volver a la caja' }} />;
}
