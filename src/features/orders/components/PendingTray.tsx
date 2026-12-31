import { useId, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { Button, figureClass } from '../../../components/ui';
import { money } from '../../../lib/format';
import type { LineView } from '../model';
import { LineDetails } from './LineDetails';
import { QuantityStepper } from './QuantityStepper';

interface Props {
  /** Líneas pendientes de enviar, sin anuladas. */
  lines: LineView[];
  saving: boolean;
  defaultOpen?: boolean;
  /** Se mantiene sin pendientes, para que "Enviar" no aparezca de golpe bajo el dedo. */
  keepWhenEmpty?: boolean;
  onSend: () => void;
  onQuantity: (line: LineView, quantity: number) => void;
  onRemove: (line: LineView) => void;
}

export function PendingTray({ lines, saving, defaultOpen = false, keepWhenEmpty = false, onSend, onQuantity, onRemove }: Props) {
  const [open, setOpen] = useState(defaultOpen);
  const listId = useId();
  if (!lines.length && !keepWhenEmpty) return null;
  const total = lines.reduce((sum, line) => sum + line.total, 0);
  const Icon = open ? ChevronDown : ChevronUp;
  return <section aria-label="Pendientes de enviar" className="bg-surface">
    <button type="button" aria-expanded={open && lines.length > 0} aria-controls={listId} disabled={!lines.length} onClick={() => setOpen(value => !value)} className="flex min-h-control w-full cursor-pointer items-center gap-2 px-pad py-2 text-left disabled:cursor-default disabled:text-muted">
      <Icon aria-hidden="true" className="size-5 shrink-0" />
      <span className="flex-1 font-bold">{lines.reduce((sum, line) => sum + line.quantity, 0)} por enviar</span>
      <span className={`${figureClass} text-figure`}>{money.format(total)}</span>
    </button>
    <ul id={listId} hidden={!open || !lines.length} className="m-0 max-h-[40svh] list-none divide-y divide-border-soft overflow-y-auto border-t border-border-soft p-0">{lines.map(line => <li key={line.id} className="px-pad py-3">
      <div className="flex justify-between gap-3"><span className="min-w-0 break-words font-semibold">{line.quantity} × {line.name}</span><span className={`${figureClass} shrink-0`}>{money.format(line.total)}</span></div>
      <LineDetails line={line} />
      <div className="mt-2 flex items-center justify-between gap-3">
        <QuantityStepper name={line.name} value={line.quantity} disabled={saving} onChange={quantity => onQuantity(line, quantity)} />
        <Button variant="danger" disabled={saving} onClick={() => onRemove(line)} aria-label={`Quitar ${line.name}`}>{line.quantity > 1 ? 'Quitar todo' : 'Quitar'}</Button>
      </div>
    </li>)}</ul>
    <div className="px-pad py-2"><Button variant="primary" size="lg" disabled={saving || !lines.length} onClick={onSend} className="w-full">{saving ? 'Procesando…' : 'Enviar a cocina/barra'}</Button></div>
  </section>;
}
