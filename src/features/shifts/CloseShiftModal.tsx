import { useRef, useState, type FormEvent } from 'react';
import { Modal } from '../../components/Modal';
import { Button, fieldClass, figureClass, labelClass } from '../../components/ui';
import { money } from '../../lib/format';
import { validPesos } from '../payments/model';
import { differenceLabel, shiftError } from './model';
import { closeShift, type CashShift, type ShiftTotals } from './service';

interface Props {
  shift: CashShift & { totals: ShiftTotals };
  /** Con pedidos abiertos la base no deja cerrar. */
  openOrders: number;
  onClose: () => void;
  onSaved: () => void;
}

export function CloseShiftModal({ shift, openOrders, onClose, onSaved }: Props) {
  const [counted, setCounted] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const lock = useRef(false);
  const expected = shift.totals.expected_cash;
  const amount = Number(counted);
  const valid = counted.trim() !== '' && validPesos(amount);
  const difference = amount - expected;
  const needsNotes = valid && difference !== 0;
  const ready = valid && confirmed && (!needsNotes || notes.trim().length >= 3);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (lock.current || !ready) return;
    lock.current = true; setBusy(true); setError('');
    try { await closeShift(shift.id, amount, expected, notes); onSaved(); }
    catch (failure) { setError(shiftError(failure)); }
    finally { lock.current = false; setBusy(false); }
  }
  return <Modal title="Cerrar turno de caja" busy={busy} onClose={onClose}>
    {openOrders > 0 ? <div className="flex flex-col gap-3">
      <p role="status" className="m-0 rounded-lg bg-warning-soft p-3 text-warning">{openOrders === 1 ? 'Queda 1 pedido abierto.' : `Quedan ${openOrders} pedidos abiertos.`} Cóbralos o anúlalos antes de cerrar el turno.</p>
      <Button variant="primary" onClick={onClose}>Entendido</Button>
    </div> : <form onSubmit={submit} className="flex flex-col gap-4">
      <p className="m-0 text-sm text-muted">Cuenta todo el efectivo, incluidos el fondo inicial y las propinas. El cierre queda guardado y no se puede editar.</p>
      <p className="m-0"><span className={`block ${labelClass}`}>Efectivo esperado</span><span className={`${figureClass} text-figure-lg`}>{money.format(expected)}</span></p>
      <label className="text-sm font-semibold">Efectivo contado (CLP)
        <input autoFocus type="number" inputMode="numeric" min="0" max="1000000000000" step="1" required disabled={busy} value={counted} onChange={event => setCounted(event.target.value)} className={`${fieldClass} mt-2`} />
      </label>
      {valid && <p role="status" className={`m-0 rounded-lg p-3 font-semibold ${difference === 0 ? 'bg-success-soft text-success' : 'bg-warning-soft text-warning'}`}>{differenceLabel(difference)}{difference !== 0 && `: ${money.format(Math.abs(difference))}`}</p>}
      <label className="text-sm font-semibold">Observaciones {needsNotes ? '(obligatorias por la diferencia)' : '(opcionales)'}
        <textarea maxLength={500} required={needsNotes} minLength={needsNotes ? 3 : undefined} disabled={busy} value={notes} onChange={event => setNotes(event.target.value)} className={`${fieldClass} mt-2`} />
      </label>
      <label className="flex min-h-control items-center gap-3 text-sm"><input type="checkbox" required disabled={busy} checked={confirmed} onChange={event => setConfirmed(event.target.checked)} className="size-5 shrink-0" />Confirmo el efectivo contado y el cierre del turno compartido.</label>
      {error && <p role="alert" className="m-0 rounded-lg bg-danger-soft p-3 text-sm text-danger">{error}</p>}
      <Button type="submit" variant="primary" size="lg" disabled={busy || !ready}>{busy ? 'Cerrando turno…' : 'Confirmar cierre'}</Button>
    </form>}
  </Modal>;
}
