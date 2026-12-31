import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { Badge, buttonClass, cardClass, EmptyState, ErrorState, figureClass, labelClass, LoadingState, PageHeader } from '../../../components/ui';
import { useAuth } from '../../../context/auth-context';
import { CancelLine } from '../../../features/orders/CancelLine';
import { AddCharge } from '../../../features/orders/AddCharge';
import { CancelOrder } from '../../../features/orders/CancelOrder';
import { SentItemsList } from '../../../features/orders/components/SentItemsList';
import type { LineView } from '../../../features/orders/model';
import { useMarkOrderSeen } from '../../../features/orders/seen';
import { chargeBlocker, waitStart } from '../../../features/payments/model';
import { PaymentForm } from '../../../features/payments/PaymentForm';
import { fetchCheckout, methods, type PaymentMethod, type Settlement } from '../../../features/payments/service';
import { OrderPrint } from '../../../features/printing/OrderPrint';
import { elapsed, money, time } from '../../../lib/format';
import { hasPermission } from '../../../lib/permissions';
import { useResource } from '../../../lib/useResource';
import { canUseWorkspace } from '../../../lib/workspaces';
import { useCajaShift } from '../shift';

export function Checkout() {
  const { orderId = '' } = useParams();
  return <OrderCheckout key={orderId} orderId={orderId} />;
}

const backToQueue = <Link to="/caja" className={buttonClass('primary', 'lg')}>Volver a la cola</Link>;

function OrderCheckout({ orderId }: { orderId: string }) {
  const { profile, user } = useAuth();
  const shift = useCajaShift();
  const tenantId = profile?.tenant_id;
  const checkout = useResource(tenantId ? `${tenantId}:${orderId}` : null, signal => fetchCheckout(tenantId!, orderId, signal), { refreshMs: 15_000, live: true });
  const [receipt, setReceipt] = useState<{ payment: Settlement; method: PaymentMethod; table: string } | null>(null);
  const [cancelled, setCancelled] = useState('');
  const [cancelling, setCancelling] = useState<LineView | null>(null);
  const data = checkout.data;
  useMarkOrderSeen(user?.id, data?.row ?? null);

  // Los resultados van primero: después de cobrar o anular, el pedido ya no está abierto.
  if (receipt) return <section aria-labelledby="paid-title" className={`${cardClass} mx-auto flex max-w-md flex-col gap-3 p-pad text-center`}>
    <div role="status">
      <h1 id="paid-title" className="m-0 text-title">Pago registrado</h1>
      <p className="m-0 mt-1 text-muted">Mesa {receipt.table} · {methods[receipt.method]} · {money.format(receipt.payment.amount)}. Pedido cerrado y mesa disponible.</p>
      {receipt.method === 'CASH' && <p className="m-0 mt-4"><span className={`block ${labelClass}`}>Vuelto</span><span className={`${figureClass} text-5xl`}>{money.format(receipt.payment.change)}</span></p>}
    </div>
    <Link to="/caja" autoFocus className={buttonClass('primary', 'lg')}>Volver a la cola</Link>
    <OrderPrint orderId={orderId} label="Imprimir cuenta" className={buttonClass('secondary')} />
  </section>;
  if (cancelled) return <EmptyState title="Pedido anulado" description={cancelled} action={backToQueue} />;
  if (checkout.error) return <ErrorState message="No pudimos consultar este pedido. Revisa tu conexión e inténtalo nuevamente." onRetry={checkout.reload} />;
  if (!data) return checkout.loading ? <LoadingState>Preparando el cobro…</LoadingState> : <EmptyState title="Pedido no encontrado" description="El pedido no existe o no pertenece a tu restaurante." action={backToQueue} />;

  const { order, table, row, lines, paid } = data;
  const tableNumber = table?.table_number ?? 'sin número';
  if (order.status !== 'OPEN') return <EmptyState
    title={order.status === 'CLOSED' ? 'Este pedido ya fue cobrado' : 'Este pedido está anulado'}
    description={order.status === 'CLOSED' ? `Mesa ${tableNumber} · Cobrado ${money.format(paid)}${data.change > 0 ? ` · Vuelto ${money.format(data.change)}` : ''}.` : `El pedido de la mesa ${tableNumber} no se puede cobrar.`}
    action={backToQueue} />;

  const active = lines.filter(line => !line.cancelled);
  const pending = active.filter(line => line.status === 'PENDING').length;
  const blocker = chargeBlocker({ items_pending: pending, items_sent: active.length - pending, items_served: 0 }, order.subtotal);
  const wait = row && waitStart(row);
  const salonTable = profile && canUseWorkspace(profile.role, 'salon') ? `/salon/mesas/${order.table_id}` : null;

  return <>
    <Link to="/caja" className={buttonClass('ghost', 'md', 'mb-2 -ml-4')}><ArrowLeft aria-hidden="true" className="size-5" />Cola de cobros</Link>
    <PageHeader title={`Cobrar mesa ${tableNumber}`}
      description={[table?.zone, row?.waiter_name ?? 'Sin mesero', order.created_at && `abierto ${elapsed(order.created_at)}`].filter(Boolean).join(' · ')}
      actions={row?.bill_requested && wait ? <Badge tone="warning">Cuenta solicitada{wait.sinceBill ? ` a las ${time.format(new Date(wait.from))}` : ''}</Badge> : undefined} />
    <div className="grid items-start gap-stack lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
      <div className="flex min-w-0 flex-col gap-stack">
        <section aria-label="Detalle del pedido" className="flex flex-col gap-stack">
          <SentItemsList lines={lines} saving={false} includePending onCancel={tenantId && hasPermission(profile?.role, 'cancelSentItems') ? setCancelling : undefined} />
          {cancelling && <CancelLine line={cancelling} onClose={() => setCancelling(null)} onCancelled={() => { checkout.reload(); shift.reload(); }} />}
          <p className={`${cardClass} m-0 flex items-baseline justify-between gap-4 px-pad py-3`}><span className="font-bold">Subtotal</span><span className={`${figureClass} text-figure`}>{money.format(order.subtotal)}</span></p>
        </section>
        <section aria-label="Otras acciones" className="flex flex-wrap gap-2">
          {hasPermission(profile?.role, 'collectPayments') && <AddCharge orderId={order.id} onAdded={() => { checkout.reload(); shift.reload(); }} />}
          <OrderPrint orderId={order.id} label="Imprimir cuenta" className={buttonClass('secondary')} />
          {salonTable && <Link to={salonTable} className={buttonClass('secondary')}>Ver mesa</Link>}
          {tenantId && hasPermission(profile?.role, 'cancelOrders') && <CancelOrder tenantId={tenantId} orderId={order.id} tableNumber={tableNumber} onCancelled={message => { setCancelled(message); shift.reload(); }} />}
        </section>
      </div>
      {/* Bloqueado, el motivo va primero en pantallas angostas. */}
      <section aria-label="Cobro" className={`${cardClass} min-w-0 p-pad ${blocker ? 'max-lg:order-first' : ''}`}>
        {blocker ? <div role="status" className="flex flex-col gap-3">
          <p className="m-0 rounded-lg bg-danger-soft p-3 text-danger">
            <strong className="block text-lg">No se puede cobrar todavía</strong>
            {blocker === 'pending'
              ? `Hay ${pending === 1 ? '1 producto sin enviar' : `${pending} productos sin enviar`}. Envíalos a cocina o barra, o quítalos, desde la mesa.`
              : 'El pedido no tiene productos. Agrégalos desde la mesa o anúlalo.'}
          </p>
          {salonTable && <Link to={salonTable} className={buttonClass('primary', 'lg')}>Ir a la mesa</Link>}
        </div> : <PaymentForm orderId={order.id} subtotal={order.subtotal} currentTip={order.tip_amount} paid={paid}
          onSettled={(payment, method) => { setReceipt({ payment, method, table: tableNumber }); shift.reload(); }}
          onStale={() => { checkout.reload(); shift.reload(); }} />}
      </section>
    </div>
  </>;
}
