// Editor del detalle de mesa antiguo, que hoy solo usa /caja/cobro/:orderId. La fase 4 lo reemplaza.
import { ErrorState, LoadingState } from '../../components/ui';
import { useResource } from '../../lib/useResource';
import { AddProducts } from './components/AddProducts';
import { PendingTray } from './components/PendingTray';
import { SentItemsList } from './components/SentItemsList';
import { useOrderActions } from './components/useOrderActions';
import { DispatchHistory } from './DispatchHistory';
import { lineViews, pendingLines } from './model';
import { fetchOrderEditor } from './service';

export function OrderEditor({ tenantId, orderId, canEdit, onChanged }: { tenantId: string; orderId: string; canEdit: boolean; onChanged: (message?: string) => void }) {
  const editor = useResource(orderId, (signal, id) => fetchOrderEditor(tenantId, id, signal));
  const data = editor.data;
  const actions = useOrderActions(tenantId, orderId, data?.lines ?? [], onChanged);
  if (editor.error) return <div className="mt-6"><ErrorState message="No pudimos cargar los productos del pedido." onRetry={editor.reload} /></div>;
  if (!data) return <div className="mt-6"><LoadingState>Cargando productos y opciones…</LoadingState></div>;
  const lines = lineViews(data.lines, data.extras, data.catalog.products);
  const pending = pendingLines(lines);
  return <>
    <div className="mt-6 grid items-start gap-6 lg:grid-cols-2">
      <section aria-label="Productos del pedido" className="flex min-w-0 flex-col gap-stack">
        <h2 className="m-0 text-xl">Productos del pedido</h2>
        {actions.error && <p role="alert" className="m-0 rounded-lg bg-danger-soft p-4 text-sm text-danger">{actions.error}</p>}
        {canEdit && pending.length > 0 && <div className="overflow-hidden rounded-2xl border border-border"><PendingTray lines={pending} saving={actions.saving} defaultOpen onSend={() => void actions.send(pending.map(line => line.id))} onQuantity={(line, quantity) => void actions.setQuantity(line, quantity)} onRemove={line => void actions.remove(line)} /></div>}
        <SentItemsList lines={lines} saving={actions.saving} includePending={!canEdit} onServe={canEdit ? line => void actions.serve(line) : undefined} />
      </section>
      {canEdit && <section aria-label="Agregar productos" className="min-w-0">
        <h2 className="mt-0 mb-stack text-xl">Agregar productos</h2>
        <AddProducts data={data} actions={actions} disabled={actions.saving} />
      </section>}
    </div>
    <DispatchHistory jobs={data.jobs} />
  </>;
}
