import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Modal } from '../../components/Modal';
import { Button, buttonClass, Field, fieldClass, Notice } from '../../components/ui';
import { fetchPrintableOrder } from './service';
import { printItems, printItemTotal, printLabels, type PrintableOrder, type PrintScope } from './model';
import './print.css';
import { money, dateTime as date } from '../../lib/format';
import { suggestedTip } from '../payments/model';

function Receipt({ order, scope, preparedAt }: { order: PrintableOrder; scope: PrintScope; preparedAt: Date }) {
  const items = printItems(order, scope);
  // Mientras el pedido no se cobra no hay propina registrada: la cuenta lleva la sugerida, ya sumada al total.
  const suggested = order.status === 'OPEN' && order.tip === 0;
  const tip = suggested ? suggestedTip(order.subtotal) : order.tip;
  return <article className="order-receipt">
    <header><p className="receipt-brand">restaurant-pos</p><h2>{printLabels[scope]}</h2><p className="receipt-table">Mesa {order.table_number}</p><p>{order.zone}</p><p>Pedido {order.id.slice(0, 8)}</p>{order.created_at && <p>Apertura: {date.format(new Date(order.created_at))}</p>}<p>Emitido: {date.format(preparedAt)}</p></header>
    <p className="receipt-notice">{order.status === 'CLOSED' ? 'PEDIDO CERRADO' : order.status === 'CANCELLED' ? 'PEDIDO ANULADO' : 'PEDIDO ABIERTO'} · COPIA MANUAL</p>
    <ul>{items.map(item => <li key={item.id}><div className="receipt-row"><strong>{item.quantity} × {item.name}</strong>{scope === 'ALL' && <span>{money.format(printItemTotal(item))}</span>}</div>{item.extras.map((extra, index) => <p className="receipt-extra" key={index}>+ {extra.name}{scope === 'ALL' && extra.extra_price > 0 ? ' (' + money.format(extra.extra_price) + ' c/u)' : ''}</p>)}{item.notes && <p className="receipt-notes">Nota: {item.notes}</p>}{item.status === 'PENDING' && <p className="receipt-pending">PENDIENTE DE ENVIAR</p>}</li>)}</ul>
    {scope === 'ALL' && <dl className="receipt-totals"><div className="receipt-row"><dt>Consumo</dt><dd>{money.format(order.subtotal)}</dd></div><div className="receipt-row"><dt>{suggested ? 'Propina sugerida (10%)' : 'Propina'}</dt><dd>{money.format(tip)}</dd></div><div className="receipt-row receipt-total"><dt>Total</dt><dd>{money.format(order.total + (suggested ? tip : 0))}</dd></div></dl>}
    <footer><p>{scope === 'ALL' ? 'Detalle del pedido · No es documento tributario' : 'Copia del pedido para ' + printLabels[scope].toLocaleLowerCase('es')}</p><p>Esta impresión no envía ni modifica las comandas.</p></footer>
  </article>;
}
function Preview({ orderId, onClose }: { orderId: string; onClose: () => void }) {
  const [order, setOrder] = useState<PrintableOrder | null>(null);
  const [scope, setScope] = useState<PrintScope>('ALL');
  const [error, setError] = useState(false);
  const [printError, setPrintError] = useState('');
  const [revision, setRevision] = useState(0);
  const [preparedAt] = useState(() => new Date());
  useEffect(() => {
    const controller = new AbortController();
    void fetchPrintableOrder(orderId, controller.signal).then(data => { if (!controller.signal.aborted) setOrder(data); }).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [orderId, revision]);
  useEffect(() => {
    if (!order) return;
    const title = document.title;
    document.title = printLabels[scope] + ' - Mesa ' + order.table_number + ' - ' + order.id.slice(0, 8);
    return () => { document.title = title; };
  }, [order, scope]);
  const empty = order && !printItems(order, scope).length;
  return <Modal title="Imprimir pedido" onClose={onClose}>
    {error ? <div className="flex flex-col items-start gap-4"><Notice tone="danger" className="w-full">No pudimos preparar el pedido para imprimir.</Notice><Button variant="primary" onClick={() => { setError(false); setRevision(value => value + 1); }}>Reintentar</Button></div> : !order ? <p role="status" className="m-0 text-sm text-muted">Preparando pedido…</p> : <>
      <Field label="Contenido"><select value={scope} onChange={event => setScope(event.target.value as PrintScope)} className={fieldClass}>{Object.entries(printLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
      <p className="my-4 text-sm text-muted">Formato de 80 mm. En el diálogo del navegador puedes imprimir o guardar como PDF. Desactiva los encabezados y pies de página del navegador para obtener un ticket limpio.</p>
      {empty ? <Notice tone="warning" className="my-5">No hay productos para {scope === 'ALL' ? 'imprimir en este pedido' : printLabels[scope].toLocaleLowerCase('es')}.</Notice> : <div className="overflow-x-auto rounded-lg bg-background p-3"><Receipt order={order} scope={scope} preparedAt={preparedAt} /></div>}
      {printError && <Notice tone="danger" className="mt-4">{printError}</Notice>}
      <Button variant="primary" disabled={Boolean(empty)} className="mt-5 w-full" onClick={() => { setPrintError(''); try { window.print(); } catch { setPrintError('No pudimos abrir la impresión. Revisa la configuración de tu navegador.'); } }}>Imprimir / Guardar como PDF</Button>
      {!empty && createPortal(<div id="order-print-root"><Receipt order={order} scope={scope} preparedAt={preparedAt} /></div>, document.body)}
    </>}
  </Modal>;
}
const triggerClass = buttonClass('secondary', 'md', 'mt-5');
export function OrderPrint({ orderId, className = triggerClass, label = 'Imprimir pedido' }: { orderId: string; className?: string; label?: string }) {
  const [open, setOpen] = useState(false);
  return <><button type="button" onClick={() => setOpen(true)} className={className}>{label}</button>{open && <Preview orderId={orderId} onClose={() => setOpen(false)} />}</>;
}
