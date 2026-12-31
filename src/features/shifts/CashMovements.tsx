import { useRef, useState, type FormEvent } from 'react';
import { Modal } from '../../components/Modal';
import { Button, Chips, fieldClass, figureClass } from '../../components/ui';
import { useAuth } from '../../context/auth-context';
import { dateTime, money } from '../../lib/format';
import { useResource } from '../../lib/useResource';
import { validPesos } from '../payments/model';
import { shiftError } from './model';
import { fetchMovements, recordMovement } from './service';
import { newId } from '../../lib/id';

type Kind = 'IN' | 'OUT';

export function MovementModal({ shiftId, expected, onClose, onSaved }: { shiftId: string; expected: number; onClose: () => void; onSaved: () => void }) {
  const [kind, setKind] = useState<Kind>('IN');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const attempt = useRef<{ id: string; fingerprint: string } | null>(null);
  const lock = useRef(false);
  const value = Number(amount);
  const valid = amount.trim() !== '' && validPesos(value) && value > 0 && reason.trim().length >= 3 && (kind !== 'OUT' || value <= expected);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (lock.current || !valid || !confirmed) return;
    lock.current = true; setBusy(true); setError('');
    const fingerprint = JSON.stringify([shiftId, kind, value, reason.trim()]);
    if (attempt.current?.fingerprint !== fingerprint) attempt.current = { id: newId(), fingerprint };
    try { await recordMovement({ id: attempt.current.id, shiftId, kind, amount: value, reason, expected }); onSaved(); }
    catch (failure) { setError(shiftError(failure)); }
    finally { lock.current = false; setBusy(false); }
  }
  return <Modal title="Movimiento de efectivo" busy={busy} onClose={onClose}><form onSubmit={submit} className="flex flex-col gap-4">
    <Chips<Kind> label="Tipo de movimiento" value={kind} onChange={next => { if (!busy) { setKind(next); setConfirmed(false); setError(''); } }} items={[{ value: 'IN', label: 'Ingreso' }, { value: 'OUT', label: 'Retiro' }]} />
    <p className="m-0 text-sm text-muted">Efectivo esperado: {money.format(expected)}. El movimiento queda registrado con tu nombre y su motivo.</p>
    <label className="text-sm font-semibold">Importe (CLP)
      <input autoFocus required type="number" inputMode="numeric" min="1" max={kind === 'OUT' ? Math.max(0, expected) : 1000000000000} step="1" disabled={busy} value={amount} onChange={event => setAmount(event.target.value)} className={`${fieldClass} mt-2`} />
    </label>
    <label className="text-sm font-semibold">Motivo
      <textarea required minLength={3} maxLength={500} disabled={busy} value={reason} onChange={event => setReason(event.target.value)} placeholder={kind === 'IN' ? 'Ej.: fondo adicional para vuelto' : 'Ej.: compra de insumos o retiro de seguridad'} className={`${fieldClass} mt-2`} />
    </label>
    {kind === 'OUT' && validPesos(value) && value > expected && <p role="alert" className="m-0 text-sm text-danger">El retiro supera el efectivo esperado.</p>}
    {valid && <p className="m-0 text-sm font-semibold">Efectivo esperado después: {money.format(expected + (kind === 'IN' ? value : -value))}</p>}
    <label className="flex min-h-control items-center gap-3 text-sm"><input type="checkbox" required disabled={busy} checked={confirmed} onChange={event => setConfirmed(event.target.checked)} className="size-5 shrink-0" />Confirmo que el efectivo fue {kind === 'IN' ? 'ingresado a' : 'retirado de'} la caja.</label>
    {error && <p role="alert" className="m-0 rounded-lg bg-danger-soft p-3 text-sm text-danger">{error}</p>}
    <Button type="submit" variant="primary" size="lg" disabled={busy || !valid || !confirmed}>{busy ? 'Registrando…' : kind === 'IN' ? 'Registrar ingreso' : 'Registrar retiro'}</Button>
  </form></Modal>;
}

/** `version` cambia cuando se registra un movimiento, para volver a cargar la lista. */
export function MovementList({ shiftId, version = 0 }: { shiftId: string; version?: number }) {
  const { profile } = useAuth();
  const [page, setPage] = useState(0);
  const tenantId = profile?.tenant_id;
  const movements = useResource(tenantId ? `${shiftId}:${page}:${version}` : null, signal => fetchMovements(tenantId!, shiftId, page, signal));
  const data = movements.data;
  if (movements.error) return <div role="alert" className="p-pad"><p className="m-0 mb-3 text-sm text-danger">No pudimos cargar los movimientos.</p><Button onClick={movements.reload}>Reintentar</Button></div>;
  if (!data) return <p role="status" className="m-0 p-pad text-sm text-muted">Cargando movimientos…</p>;
  return <>
    {data.rows.length ? <ul className="m-0 list-none divide-y divide-border-soft p-0">{data.rows.map(item => <li key={item.id} className="px-pad py-3">
      <div className="flex justify-between gap-4 font-semibold"><span>{item.kind === 'IN' ? 'Ingreso' : 'Retiro'}</span><span className={figureClass}>{item.kind === 'IN' ? '+' : '−'}{money.format(item.amount)}</span></div>
      <p className="m-0 whitespace-pre-wrap break-words text-sm">{item.reason}</p>
      <p className="m-0 text-sm text-muted">{dateTime.format(new Date(item.created_at))} · {item.recorded_by_name}</p>
    </li>)}</ul> : <p className="m-0 p-pad text-sm text-muted">Este turno no tiene ingresos ni retiros.</p>}
    {data.count > 20 && <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-soft p-pad">
      <Button disabled={page === 0} onClick={() => setPage(page - 1)}>Anterior</Button>
      <p className="m-0 text-sm text-muted">Página {page + 1} de {Math.ceil(data.count / 20)}</p>
      <Button disabled={(page + 1) * 20 >= data.count} onClick={() => setPage(page + 1)}>Siguiente</Button>
    </div>}
  </>;
}
