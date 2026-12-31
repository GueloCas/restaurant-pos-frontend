import { useRef, useState } from 'react';
import { Modal } from '../../components/Modal';
import { Button, fieldClass } from '../../components/ui';
import { cancellationReasonLimit, orderError, validCancellationReason, type LineView } from './model';
import { cancelOrderLine } from './service';
import { QuantityStepper } from './components/QuantityStepper';

export function CancelLine({ line, onClose, onCancelled }: { line: LineView; onClose: () => void; onCancelled: (message: string) => void }) {
  // Parte en una: lo habitual es que se haya marcado una de más.
  const [units, setUnits] = useState(1);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const busy = useRef(false);
  const valid = validCancellationReason(reason);
  const confirm = async () => {
    if (busy.current || !valid) return;
    busy.current = true; setSaving(true); setError('');
    try {
      // Si la fila junta varios envíos, se descuenta desde el más reciente.
      let left = units;
      for (const part of [...(line.parts ?? [line])].reverse()) {
        if (!left) break;
        const taken = Math.min(left, part.quantity);
        await cancelOrderLine(part.id, taken, part.quantity, reason);
        left -= taken;
      }
      onClose(); onCancelled(`Se anuló ${units} × ${line.name}.`);
    }
    catch (failure) { setError(orderError('change', failure)); }
    finally { busy.current = false; setSaving(false); }
  };
  return <Modal title={`Anular ${line.name}`} busy={saving} onClose={onClose}>
    <p className="mt-0 mb-4 text-sm text-muted">Se descuenta del total y no se puede deshacer. Como ya se envió, avisa a cocina o barra.</p>
    {line.quantity > 1 && <div className="mb-4 flex items-center justify-between gap-3">
      <span className="text-sm font-medium">Unidades a anular (de {line.quantity})</span>
      <QuantityStepper name={`unidades a anular de ${line.name}`} value={units} max={line.quantity} disabled={saving} onChange={setUnits} />
    </div>}
    <label className="mb-4 block text-sm font-medium">Motivo de la anulación
      <textarea value={reason} maxLength={cancellationReasonLimit} disabled={saving} onChange={event => setReason(event.target.value)} rows={3} placeholder="Ej.: el cliente cambió de opinión" className={`${fieldClass} mt-2 font-normal`} />
    </label>
    {error && <p role="alert" className="mb-4 rounded-xl bg-danger-soft p-4 text-sm text-danger">{error}</p>}
    <div className="flex flex-wrap justify-end gap-3">
      <Button disabled={saving} onClick={onClose}>Volver</Button>
      <Button variant="danger" disabled={saving || !valid} onClick={confirm}>{saving ? 'Anulando…' : `Anular ${units}`}</Button>
    </div>
  </Modal>;
}
