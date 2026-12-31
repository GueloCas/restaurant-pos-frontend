import { useRef, useState, type FormEvent } from 'react';
import { Button, Chips, fieldClass, figureClass, labelClass } from '../../components/ui';
import { money } from '../../lib/format';
import { paymentError, paymentTotals, suggestedTip, tipAmount, type TipMode } from './model';
import { methods, settleOrder, type PaymentMethod, type Settlement } from './service';
import { newId } from '../../lib/id';

interface Props {
  orderId: string;
  subtotal: number;
  currentTip: number;
  paid: number;
  onSettled: (payment: Settlement, method: PaymentMethod) => void;
  /** El pedido cambió en la base: hay que volver a leerlo. */
  onStale: (failure: unknown) => void;
}

const staleCodes = ['ORDER_CHANGED', 'ORDER_NOT_OPEN', 'UNSENT_ITEMS', 'EMPTY_ORDER', 'NO_OPEN_CASH_SHIFT'];

export function PaymentForm({ orderId, subtotal, currentTip, paid, onSettled, onStale }: Props) {
  const [tipMode, setTipMode] = useState<TipMode>(currentTip > 0 ? 'custom' : 'none');
  const [customTip, setCustomTip] = useState(currentTip > 0 ? String(currentTip) : '');
  const [method, setMethod] = useState<PaymentMethod>('CASH');
  const [received, setReceived] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const busy = useRef(false);
  const attempt = useRef<{ fingerprint: string; id: string } | null>(null);
  const cash = method === 'CASH';
  const tip = tipAmount(tipMode, customTip, subtotal);
  const totals = paymentTotals({ subtotal, tip, paid, cash, received });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!totals.ready || tip === null || busy.current) return;
    busy.current = true; setSaving(true); setError('');
    const input = { orderId, method, tip, cashReceived: totals.received, expectedSubtotal: subtotal, expectedPaid: paid };
    // Reintentar los mismos datos usa el mismo paymentId, así que la base no duplica el pago.
    const fingerprint = JSON.stringify(input);
    if (attempt.current?.fingerprint !== fingerprint) attempt.current = { fingerprint, id: newId() };
    try { onSettled(await settleOrder({ ...input, paymentId: attempt.current.id }), method); }
    catch (failure) {
      setError(paymentError(failure));
      const message = typeof failure === 'object' && failure !== null && 'message' in failure ? String(failure.message) : '';
      if (staleCodes.some(code => message.includes(code))) onStale(failure);
      // Queda bloqueado solo mientras se guarda; tras un error se puede reintentar.
      busy.current = false; setSaving(false);
    }
  };

  const row = 'flex items-baseline justify-between gap-4';
  return <form onSubmit={submit} aria-label="Registrar el pago">
    <fieldset disabled={saving} className="m-0 flex min-w-0 flex-col gap-stack border-0 p-0">
      <div>
        <p className={`m-0 mb-1 ${labelClass}`}>Propina</p>
        <Chips<TipMode> wrap label="Propina" value={tipMode} onChange={setTipMode} items={[{ value: 'none', label: 'Sin propina' }, { value: 'ten', label: `10 % · ${money.format(suggestedTip(subtotal))}` }, { value: 'custom', label: 'Otro monto' }]} />
        {tipMode === 'custom' && <label className="mt-2 block text-sm font-semibold">Monto de la propina (CLP)
          <input type="number" inputMode="numeric" min="0" max="1000000000000" step="1" required value={customTip} onChange={event => setCustomTip(event.target.value)} className={`${fieldClass} mt-2`} />
        </label>}
      </div>
      <div>
        <p className={`m-0 mb-1 ${labelClass}`}>Medio de pago</p>
        <Chips<PaymentMethod> wrap label="Medio de pago" value={method} onChange={setMethod} items={(Object.keys(methods) as PaymentMethod[]).map(value => ({ value, label: methods[value] }))} />
      </div>
      {cash && <div>
        <label htmlFor="cash-received" className={`mb-2 block ${labelClass}`}>Efectivo recibido (CLP)</label>
        <div className="flex gap-2">
          <input id="cash-received" type="number" inputMode="numeric" min="0" max="1000000000000" step="1" required value={received} onChange={event => setReceived(event.target.value)} className={`${fieldClass} ${figureClass} min-w-0 text-figure`} />
          <Button variant="soft" disabled={saving || totals.balance === null} onClick={() => setReceived(String(totals.balance))} className="shrink-0">Justo</Button>
        </div>
      </div>}
      <dl className="m-0 flex flex-col gap-1 border-t-2 border-foreground pt-3">
        <div className={row}><dt>Consumo</dt><dd className={`${figureClass} m-0`}>{money.format(subtotal)}</dd></div>
        <div className={row}><dt>Propina</dt><dd className={`${figureClass} m-0`}>{tip === null ? '—' : money.format(tip)}</dd></div>
        {paid > 0 && <div className={row}><dt>Ya pagado</dt><dd className={`${figureClass} m-0`}>−{money.format(paid)}</dd></div>}
        <div className={row}><dt className="font-bold">Total a cobrar</dt><dd className={`${figureClass} m-0 text-figure-lg`}>{totals.balance === null ? '—' : money.format(totals.balance)}</dd></div>
        {cash && <div className={row}><dt className="font-bold">Vuelto</dt><dd className={`${figureClass} m-0 text-figure-lg`}>{totals.change === null ? '—' : money.format(totals.change)}</dd></div>}
      </dl>
      {cash && totals.balance !== null && totals.received !== null && totals.change === null && <p role="status" className="m-0 text-sm text-danger">El efectivo recibido no cubre el total.</p>}
      {error && <p role="alert" className="m-0 rounded-lg bg-danger-soft p-3 text-sm text-danger">{error}</p>}
      <Button type="submit" variant="go" size="lg" disabled={saving || !totals.ready}>{saving ? 'Registrando pago…' : 'Confirmar pago y cerrar pedido'}</Button>
    </fieldset>
  </form>;
}
