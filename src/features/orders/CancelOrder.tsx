import { useRef, useState } from 'react';
import { Modal } from '../../components/Modal';
import { cancelOrder } from './service';
import { cancelOrderError, cancellationReasonLimit, validCancellationReason } from './model';

export function CancelOrder({ tenantId, orderId, tableNumber, onCancelled }: { tenantId: string; orderId: string; tableNumber: string; onCancelled: (message: string) => void }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const busy = useRef(false);
  const valid = validCancellationReason(reason);
  const confirm = async () => {
    if (busy.current || !valid) return;
    busy.current = true; setSaving(true); setError('');
    try { await cancelOrder(tenantId, orderId, reason); setOpen(false); onCancelled(`Pedido de la mesa ${tableNumber} anulado. La mesa quedó disponible.`); }
    catch (failure) { setError(cancelOrderError(failure)); }
    finally { busy.current = false; setSaving(false); }
  };
  return <>
    <button type="button" onClick={() => { setOpen(true); setReason(''); setError(''); }} className="mt-5 min-h-11 cursor-pointer rounded-xl border border-danger/40 px-4 py-2 text-sm font-medium text-danger hover:bg-danger-soft">Anular pedido</button>
    {open && <Modal title={`Anular pedido de la mesa ${tableNumber}`} busy={saving} onClose={() => setOpen(false)}>
      <p className="mb-4 text-sm text-muted">El pedido quedará anulado y la mesa volverá a estar disponible. Esta acción no se puede deshacer. Si ya se enviaron comandas, avisa a cocina o barra.</p>
      <label htmlFor="cancel-reason" className="mb-2 block text-sm font-medium">Motivo de la anulación</label>
      <textarea id="cancel-reason" value={reason} maxLength={cancellationReasonLimit} disabled={saving} onChange={event => setReason(event.target.value)} rows={3} placeholder="Ej.: mesa abierta por error, clientes se retiraron sin consumir" className="mb-2 w-full rounded-xl border border-border bg-surface px-4 py-3 text-sm" />
      <p className="mb-4 text-xs text-muted">Entre 3 y {cancellationReasonLimit} caracteres. Quedará registrado en el historial.</p>
      {error && <p role="alert" className="mb-4 rounded-xl bg-danger-soft p-4 text-sm text-danger">{error}</p>}
      <div className="flex flex-wrap justify-end gap-3">
        <button type="button" disabled={saving} onClick={() => setOpen(false)} className="min-h-11 cursor-pointer rounded-xl border border-border px-4 py-2 text-sm disabled:opacity-50">Volver</button>
        <button type="button" disabled={saving || !valid} onClick={confirm} className="min-h-11 cursor-pointer rounded-xl bg-danger px-4 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50">{saving ? 'Anulando…' : 'Anular pedido'}</button>
      </div>
    </Modal>}
  </>;
}
