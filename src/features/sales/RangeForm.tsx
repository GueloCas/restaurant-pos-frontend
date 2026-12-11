import { useState, type FormEvent } from 'react';
import { Button, Field, fieldClass, cardClass } from '../../components/ui';
import { validSalesRange } from './model';

export interface DayRange { from: string; to: string }

/** Rango de días (hora de Chile) para consultar cobros, anulaciones y devoluciones. */
export function RangeForm({ range, onApply }: { range: DayRange; onApply: (range: DayRange) => void }) {
  const [from, setFrom] = useState(range.from);
  const [to, setTo] = useState(range.to);
  const [error, setError] = useState('');
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!validSalesRange(from, to)) { setError('Selecciona fechas válidas, en orden y con un máximo de 367 días.'); return; }
    setError('');
    onApply({ from, to });
  }
  return <form onSubmit={submit} className={`${cardClass} flex flex-wrap items-end gap-4 p-pad`}>
    <Field label="Desde"><input type="date" required value={from} onChange={event => setFrom(event.target.value)} className={fieldClass} /></Field>
    <Field label="Hasta"><input type="date" required value={to} onChange={event => setTo(event.target.value)} className={fieldClass} /></Field>
    <Button type="submit" variant="primary">Consultar</Button>
    {error && <p role="alert" className="m-0 w-full text-sm text-danger">{error}</p>}
  </form>;
}
