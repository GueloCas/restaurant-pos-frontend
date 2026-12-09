import { useEffect, useState } from 'react';
import { Modal } from '../../components/Modal';
import { Button } from '../../components/ui';
import { useAuth } from '../../context/auth-context';
import { dateTime as date, money } from '../../lib/format';
import { hasPermission } from '../../lib/permissions';
import { methods } from '../payments/service';
import { RefundForm } from './RefundForm';
import { fetchSaleDetail, type SaleDetail } from './service';

const method = (value: string) => methods[value as keyof typeof methods] ?? value;

/** Detalle de un pedido cobrado. Quien puede devolver pagos lo hace desde aquí. */
export function SaleDetailModal({ orderId, onClose, onRefunded }: { orderId: string; onClose: () => void; onRefunded: () => void }) {
  const { profile } = useAuth();
  const [refund, setRefund] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [data, setData] = useState<SaleDetail | null>(null);
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void fetchSaleDetail(orderId, controller.signal).then(value => { if (!controller.signal.aborted) setData(value); }).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [orderId, revision]);
  return <Modal title="Detalle del pedido cobrado" onClose={onClose} busy={busy}>
    {notice && <p role="status" className="mb-4 rounded-xl bg-primary-soft p-3 text-sm text-primary">{notice}</p>}
    {error ? <div role="alert"><p className="mb-4 text-sm text-danger">No pudimos cargar el detalle.</p><Button onClick={() => { setError(false); setRevision(value => value + 1); }}>Reintentar</Button></div> : !data ? <p role="status" className="text-sm text-muted">Cargando detalle…</p> : <>
      <p className="mb-4 break-all text-xs text-muted">Pedido {data.id} · {data.status === 'CLOSED' ? 'Cerrado' : data.status === 'OPEN' ? 'Abierto' : 'Anulado'}</p>
      <ul className="divide-y divide-border">{data.items.map(item => <li key={item.id} className="py-4"><div className="flex justify-between gap-4"><p className={item.cancelled_at ? 'text-sm text-muted line-through' : 'text-sm font-medium'}>{item.quantity} × {item.name}</p><p className="shrink-0 text-sm tabular-nums">{item.cancelled_at ? 'Anulado' : money.format(item.quantity * (item.unit_price + item.extras.reduce((sum, extra) => sum + extra.extra_price, 0)))}</p></div>{item.extras.map((extra, index) => <p key={index} className="mt-1 text-xs text-muted">{extra.name} (+{money.format(extra.extra_price)})</p>)}{item.notes && <p className="mt-2 text-xs text-muted">{item.notes}</p>}</li>)}</ul>
      <dl className="my-5 space-y-2 border-t border-border pt-4 text-sm">{[['Consumo', data.subtotal], ['Propina', data.tip], ['Total del pedido', data.total]].map(([label, amount]) => <div key={label} className="flex justify-between gap-4"><dt>{label}</dt><dd className="font-semibold tabular-nums">{money.format(Number(amount))}</dd></div>)}</dl>
      <h3 className="mb-3 text-base">Pagos del pedido</h3><ul className="space-y-4">{data.payments.map(payment => <li key={payment.id} className="rounded-xl bg-background p-3 text-sm"><p>{method(payment.method)} · {payment.status === 'REFUNDED' ? 'Devuelto' : 'Completado'} · {money.format(payment.amount)}</p><p className="mt-1 text-xs text-muted">{date.format(new Date(payment.created_at))}</p>{payment.cash_received !== null && <p className="mt-2 text-xs text-muted">Recibido: {money.format(payment.cash_received)} · Vuelto: {money.format(payment.change ?? 0)}</p>}</li>)}</ul>
      {data.refunds.map(record => <p key={record.payment_id} className="mt-4 rounded-xl bg-warning-soft p-3 text-sm">Devolución del pago {record.payment_id.slice(0, 8)} · {date.format(new Date(record.created_at))}<span className="mt-2 block">Motivo: {record.reason}</span></p>)}
      {hasPermission(profile?.role, 'refundPayments') && data.status === 'CLOSED' && <div className="mt-5 space-y-3">{data.payments.filter(payment => payment.status === 'COMPLETED').map(payment => <div key={payment.id}>{refund === payment.id ? <RefundForm paymentId={payment.id} amount={payment.amount} onBusy={setBusy} onCancel={() => setRefund(null)} onSaved={() => { setRefund(null); setNotice('Devolución registrada.'); setData(null); setRevision(value => value + 1); onRefunded(); }} /> : <Button variant="danger" disabled={refund !== null || busy} onClick={() => { setNotice(''); setRefund(payment.id); }}>Registrar devolución · {method(payment.method)} · {money.format(payment.amount)}</Button>}</div>)}</div>}
      <p className="mt-5 text-xs text-muted">Los importes corresponden al pedido registrado. Los nombres de productos se muestran según el catálogo actual.</p>
    </>}
  </Modal>;
}
