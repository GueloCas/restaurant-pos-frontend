import { useRef, useState, type FormEvent } from 'react';
import { Button, fieldClass } from '../../components/ui';
import { validPesos } from '../payments/model';
import { shiftError } from './model';
import { openShift } from './service';
import { newId } from '../../lib/id';

export function OpenShiftForm({ onOpened }: { onOpened: () => void }) {
  const [cash, setCash] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  const attempt = useRef<{ id: string; cash: number } | null>(null);
  const amount = Number(cash);
  const valid = cash.trim() !== '' && validPesos(amount);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (lock.current || !valid) return;
    lock.current = true; setBusy(true); setError('');
    if (attempt.current?.cash !== amount) attempt.current = { id: newId(), cash: amount };
    try { await openShift(attempt.current.id, amount); onOpened(); }
    catch (failure) { setError(shiftError(failure)); onOpened(); }
    finally { lock.current = false; setBusy(false); }
  }
  return <form onSubmit={submit} className="flex flex-col gap-3 text-left">
    <label className="text-sm font-semibold">Fondo inicial en efectivo (CLP)
      <input type="number" inputMode="numeric" min="0" max="1000000000000" step="1" required disabled={busy} value={cash} onChange={event => setCash(event.target.value)} className={`${fieldClass} mt-2`} />
    </label>
    {error && <p role="alert" className="m-0 rounded-lg bg-danger-soft p-3 text-sm text-danger">{error}</p>}
    <Button type="submit" variant="primary" size="lg" disabled={busy || !valid}>{busy ? 'Abriendo turno…' : 'Abrir turno'}</Button>
  </form>;
}
