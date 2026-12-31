import { useContext, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ArrowLeft, RefreshCw } from 'lucide-react';
import { Badge, Button, buttonClass, cardClass, EmptyState, ErrorState, figureClass, LoadingState, tabPanelProps, Tabs } from '../../../components/ui';
import { useAuth } from '../../../context/auth-context';
import type { BoardOrder } from '../../../features/dashboard/model';
import { CancelLine } from '../../../features/orders/CancelLine';
import { CancelOrder } from '../../../features/orders/CancelOrder';
import { AddProducts } from '../../../features/orders/components/AddProducts';
import { PendingTray } from '../../../features/orders/components/PendingTray';
import { SentItemsList } from '../../../features/orders/components/SentItemsList';
import { useOrderActions } from '../../../features/orders/components/useOrderActions';
import { DispatchHistory } from '../../../features/orders/DispatchHistory';
import { canEditOrder, isUuid, lineViews, orderError, pendingLines, type LineView } from '../../../features/orders/model';
import { useMarkOrderSeen } from '../../../features/orders/seen';
import { markOwnAction } from '../../../features/orders/notices';
import { AddCharge } from '../../../features/orders/AddCharge';
import { fetchOpenOrdersBoard, fetchOrderEditor, openTableOrder } from '../../../features/orders/service';
import { paymentError } from '../../../features/payments/model';
import { requestBill } from '../../../features/payments/service';
import { OrderPrint } from '../../../features/printing/OrderPrint';
import { ReconcileTable } from '../../../features/tables/ReconcileTable';
import { fetchTableDetail, type ActiveOrder, type DiningTable } from '../../../features/tables/service';
import { elapsed, money } from '../../../lib/format';
import { hasPermission } from '../../../lib/permissions';
import { useResource } from '../../../lib/useResource';
import { SalonDockContext } from '../dock';

async function fetchScreen(tenantId: string, tableId: string, signal: AbortSignal) {
  const [detail, board] = await Promise.all([fetchTableDetail(tenantId, tableId, signal), fetchOpenOrdersBoard(signal)]);
  const editor = detail.order ? await fetchOrderEditor(tenantId, detail.order.id, signal) : null;
  return { ...detail, editor, row: board.find(row => row.order_id === detail.order?.id) ?? null };
}

export function OrderScreen() {
  const { tableId = '' } = useParams();
  return <TableOrder key={tableId} tableId={tableId} />;
}

function TableOrder({ tableId }: { tableId: string }) {
  const { profile, user } = useAuth();
  const tenantId = profile?.tenant_id;
  const location = useLocation();
  const back = (location.state as { from?: string } | null)?.from === '/salon' ? '/salon' : '/salon/mesas';
  const screen = useResource(tenantId && isUuid(tableId) ? `${tenantId}:${tableId}` : null, signal => fetchScreen(tenantId!, tableId, signal), { refreshMs: 20_000, live: true });
  const [notice, setNotice] = useState('');
  const [openError, setOpenError] = useState('');
  const [opening, setOpening] = useState(false);
  const busy = useRef(false);
  const data = screen.data;
  useMarkOrderSeen(user?.id, data?.row ?? null);

  const done = (message: string) => { setNotice(message); screen.reload(); };
  const open = async () => {
    if (busy.current) return;
    busy.current = true; setOpening(true); setOpenError('');
    try { await openTableOrder(tableId); done('Pedido abierto.'); }
    catch (failure) { setOpenError(orderError('open', failure)); screen.reload(); }
    finally { busy.current = false; setOpening(false); }
  };

  const backLink = <Link to={back} className={buttonClass('ghost', 'md', 'self-start')}><ArrowLeft aria-hidden="true" className="size-5" />{back === '/salon' ? 'Mis mesas' : 'Salón'}</Link>;
  if (!isUuid(tableId) || (data && !data.table)) return <EmptyState title="Mesa no encontrada" description="La mesa no existe o no pertenece a tu restaurante." action={backLink} />;
  if (screen.error) return <ErrorState title="No pudimos cargar la mesa" message="Revisa tu conexión e inténtalo nuevamente." onRetry={screen.reload} />;
  if (!data?.table) return <LoadingState>Consultando la mesa y su pedido…</LoadingState>;
  const { table, order, editor, row } = data;
  const mismatch = order ? table.status === 'AVAILABLE' : table.status !== 'AVAILABLE';
  const reconcile = mismatch && <div role="status" className="rounded-2xl bg-warning-soft p-pad text-warning">
    <p className="m-0">El estado de la mesa y sus pedidos no coinciden.{hasPermission(profile?.role, 'manageTables') ? '' : ' Pide a administración que la revise.'}</p>
    {hasPermission(profile?.role, 'manageTables') && <ReconcileTable tableId={tableId} onSaved={done} />}
  </div>;

  return <div className="mx-auto flex max-w-2xl flex-col gap-stack">
    <OrderHeader back={back} table={table} order={order} row={row} refreshing={screen.loading} onRefresh={screen.reload} />
    {reconcile}
    {order && editor && tenantId
      ? <ActiveOrderView key={order.id} tenantId={tenantId} table={table} order={order} row={row} editor={editor} refreshing={screen.loading} notice={notice} onNotice={setNotice} onDone={done} />
      : <>
        {notice && <p role="status" className="m-0 rounded-2xl bg-success-soft p-pad text-success">{notice}</p>}
        <section className={`${cardClass} p-pad text-center`}>
          <h2 className="text-lg">Esta mesa no tiene un pedido abierto</h2>
          {openError && <p role="alert" className="rounded-lg bg-danger-soft p-3 text-sm text-danger">{openError}</p>}
          {table.status === 'AVAILABLE' && hasPermission(profile?.role, 'createOrders') && <Button variant="primary" size="lg" disabled={opening || screen.loading} onClick={open} className="w-full">{opening ? 'Abriendo…' : 'Abrir pedido'}</Button>}
        </section>
      </>}
  </div>;
}

function OrderHeader({ back, table, order, row, refreshing, onRefresh }: { back: string; table: DiningTable; order: ActiveOrder | null; row: BoardOrder | null; refreshing: boolean; onRefresh: () => void }) {
  const icon = buttonClass('ghost', 'md', 'min-w-control shrink-0 px-0!');
  return <header className="sticky top-0 z-10 -mx-pad -mt-pad border-b-2 border-foreground bg-surface px-2 py-2">
    <div className="flex items-center gap-2">
      <Link to={back} aria-label={back === '/salon' ? 'Volver a Mis mesas' : 'Volver al salón'} className={icon}><ArrowLeft aria-hidden="true" className="size-5" /></Link>
      <h1 className={`${figureClass} m-0 min-w-0 flex-1 truncate text-figure-lg`}>Mesa {table.table_number}</h1>
      {order && <p className={`${figureClass} m-0 shrink-0 text-figure-lg`}><span className="sr-only">Total </span>{money.format(order.total_amount)}</p>}
      <button type="button" aria-label="Actualizar mesa" disabled={refreshing} onClick={onRefresh} className={icon}><RefreshCw aria-hidden="true" className="size-5" /></button>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-2">
      <p className="m-0 min-w-0 text-sm text-muted">{[table.zone, order && (row?.waiter_name ?? 'Sin mesero'), order?.created_at && elapsed(order.created_at)].filter(Boolean).join(' · ')}</p>
      {order && table.status === 'BILL_REQUESTED' && <Badge tone="warning">Cuenta solicitada</Badge>}
    </div>
  </header>;
}

interface ActiveProps {
  tenantId: string;
  table: DiningTable;
  order: ActiveOrder;
  row: BoardOrder | null;
  editor: Awaited<ReturnType<typeof fetchOrderEditor>>;
  refreshing: boolean;
  notice: string;
  onNotice: (message: string) => void;
  onDone: (message: string) => void;
}

type Tab = 'carta' | 'pedido';

function ActiveOrderView({ tenantId, table, order, row, editor, refreshing, notice, onNotice, onDone }: ActiveProps) {
  const { profile, user } = useAuth();
  const dock = useContext(SalonDockContext);
  const tabsId = useId();
  const [tab, setTab] = useState<Tab>(editor.lines.length ? 'pedido' : 'carta');
  const [billing, setBilling] = useState(false);
  const [billError, setBillError] = useState('');
  const billBusy = useRef(false);
  const [cancelling, setCancelling] = useState<LineView | null>(null);
  const actions = useOrderActions(tenantId, order.id, editor.lines, editor.extras, onDone);
  const canEdit = canEditOrder({ own: hasPermission(profile?.role, 'editOwnOrders'), others: hasPermission(profile?.role, 'editOtherOrders') }, user?.id, order.waiter_id);
  const lines = lineViews(editor.lines, editor.extras, editor.catalog.products);
  const pending = pendingLines(lines);
  const active = lines.filter(line => !line.cancelled);
  const saving = actions.saving || billing || refreshing;
  const billRequested = table.status === 'BILL_REQUESTED';
  const blocked = !active.length ? 'Agrega productos antes de pedir la cuenta.' : pending.length ? 'Envía los productos pendientes antes de pedir la cuenta.' : '';
  // Un aviso anterior no acompaña a la acción siguiente.
  const run = (action: () => unknown) => { onNotice(''); setBillError(''); void action(); };

  const askForBill = async () => {
    if (billBusy.current) return;
    billBusy.current = true; setBilling(true); setBillError(''); onNotice(''); actions.clearError();
    const undo = markOwnAction('bill', order.id);
    try { await requestBill(order.id); onDone('Cuenta solicitada. Caja ya puede cobrar.'); }
    catch (failure) { undo(); setBillError(paymentError(failure)); }
    finally { billBusy.current = false; setBilling(false); }
  };

  const summary = <>
    <SentItemsList lines={lines} saving={saving} includePending={!canEdit} onServe={canEdit ? (line, units) => run(() => actions.serve(line, units)) : undefined} onCancel={hasPermission(profile?.role, 'cancelSentItems') ? setCancelling : undefined} />
    {cancelling && <CancelLine line={cancelling} onClose={() => setCancelling(null)} onCancelled={onDone} />}
    <section aria-label="Acciones del pedido" className="flex flex-col gap-2">
      {canEdit && <AddCharge orderId={order.id} onAdded={() => onDone('Cargo agregado.')} />}
      {canEdit && hasPermission(profile?.role, 'requestBill') && <>
        <Button variant="primary" size="lg" disabled={saving || billRequested || blocked !== ''} onClick={askForBill}>{billing ? 'Solicitando…' : billRequested ? 'Cuenta solicitada' : 'Solicitar cuenta'}</Button>
        {!billRequested && blocked && <p className="m-0 text-sm text-muted">{blocked}</p>}
        {billError && <p role="alert" className="m-0 rounded-lg bg-danger-soft p-3 text-sm text-danger">{billError}</p>}
      </>}
      {hasPermission(profile?.role, 'collectPayments') && <Link to={`/caja/cobro/${order.id}`} className={buttonClass('go', 'lg')}>Ir a cobrar</Link>}
      <OrderPrint orderId={order.id} className={buttonClass('secondary', 'md')} />
      {hasPermission(profile?.role, 'cancelOrders') && <details className="group">
        <summary className={buttonClass('ghost', 'md', 'w-full list-none')}>Más acciones</summary>
        <div className="mt-2 flex flex-col"><CancelOrder tenantId={tenantId} orderId={order.id} tableNumber={table.table_number} onCancelled={onDone} /></div>
      </details>}
    </section>
    {editor.jobs.length > 0 && <details>
      <summary className={buttonClass('ghost', 'md', 'w-full list-none')}>Ver comandas ({editor.jobs.length})</summary>
      <DispatchHistory jobs={editor.jobs} />
    </details>}
  </>;

  const messages = <>
    {actions.error && <p role="alert" className="m-0 bg-danger-soft px-pad py-2 text-sm text-danger">{actions.error}</p>}
    {notice && <p role="status" className="m-0 bg-success-soft px-pad py-2 text-sm text-success">{notice}</p>}
  </>;

  return <>
    {!canEdit ? <>
      <p role="status" className="m-0 rounded-2xl bg-info-soft p-pad text-info">Pedido de {row?.waiter_name ?? 'otra persona'}: puedes consultarlo, pero no modificarlo.</p>
      {summary}
    </> : <div>
      <Tabs<Tab> id={tabsId} label="Secciones del pedido" value={tab} onChange={setTab} items={[{ value: 'carta', label: 'Carta' }, { value: 'pedido', label: `Pedido (${active.reduce((sum, line) => sum + line.quantity, 0)})` }]} />
      <div {...tabPanelProps(tabsId, tab)} className="flex flex-col gap-stack">
        {tab === 'carta' ? <AddProducts data={editor} actions={{ ...actions, add: (product, choice) => { onNotice(''); setBillError(''); return actions.add(product, choice); } }} disabled={saving} /> : summary}
      </div>
    </div>}
    {dock && createPortal(<div className="mx-auto max-w-2xl border-b border-border">
      {messages}
      {canEdit && <PendingTray lines={pending} saving={saving} keepWhenEmpty={tab === 'carta'} onSend={() => run(() => actions.send(pending.map(line => line.id)))} onQuantity={(line, quantity) => run(() => actions.setQuantity(line, quantity))} onRemove={line => run(() => actions.remove(line))} />}
    </div>, dock)}
  </>;
}
