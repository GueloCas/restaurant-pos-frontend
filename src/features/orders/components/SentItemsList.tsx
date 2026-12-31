import { Badge, Button, cardClass, figureClass, type Tone } from '../../../components/ui';
import { money } from '../../../lib/format';
import { groupLines, type LineView } from '../model';
import { LineDetails } from './LineDetails';

const groups: { key: string; title: string; tone: Tone; matches: (line: LineView) => boolean }[] = [
  { key: 'PENDING', title: 'Por enviar', tone: 'danger', matches: line => !line.cancelled && line.status === 'PENDING' },
  { key: 'SENT', title: 'Enviados', tone: 'info', matches: line => !line.cancelled && line.status === 'SENT' },
  { key: 'SERVED', title: 'Servidos', tone: 'neutral', matches: line => !line.cancelled && line.status === 'SERVED' },
  { key: 'CANCELLED', title: 'Anulados', tone: 'neutral', matches: line => line.cancelled },
];

interface Props {
  lines: LineView[];
  saving: boolean;
  /** En consulta se muestran también los pendientes; quien edita los tiene en la bandeja. */
  includePending: boolean;
  /** Sin onServe no se puede marcar como servido. */
  onServe?: (line: LineView, units: number) => void;
  /** Sin onCancel no se pueden anular productos ya enviados. */
  onCancel?: (line: LineView) => void;
}

export function SentItemsList({ lines, saving, includePending, onServe, onCancel }: Props) {
  const visible = groups.filter(group => includePending || group.key !== 'PENDING')
    .map(group => ({ ...group, lines: groupLines(lines.filter(group.matches)) }))
    .filter(group => group.lines.length);
  if (!visible.length) return <p className={`${cardClass} m-0 p-pad text-sm text-muted`}>{lines.length ? 'Todavía no hay productos enviados.' : 'El pedido no tiene productos.'}</p>;
  return <div className="flex flex-col gap-stack">{visible.map(group => <section key={group.key} aria-label={group.title} className={cardClass}>
    <h3 className="m-0 flex items-center justify-between gap-3 border-b-2 border-foreground px-pad py-2 text-base"><Badge tone={group.tone}>{group.title}</Badge><span className="tabular-nums text-muted">{group.lines.reduce((sum, line) => sum + line.quantity, 0)}</span></h3>
    <ul className="m-0 list-none divide-y divide-border-soft p-0">{group.lines.map(line => <li key={line.id} className="px-pad py-3">
      <div className={`flex justify-between gap-3 ${line.cancelled ? 'text-muted line-through' : ''}`}><span className="min-w-0 break-words font-semibold">{line.quantity} × {line.name}</span><span className={`${figureClass} shrink-0`}>{money.format(line.total)}</span></div>
      <LineDetails line={line} />
      {(group.key === 'SENT' || group.key === 'SERVED') && (onServe || onCancel) && <div className="mt-2 flex flex-wrap justify-end gap-2 empty:hidden">
        {onServe && group.key === 'SENT' && (line.quantity === 1
          ? <Button variant="secondary" disabled={saving} onClick={() => onServe(line, 1)} aria-label={`Marcar servido: ${line.name}`} className="flex-1">Marcar servido</Button>
          : <>
            <Button variant="secondary" disabled={saving} onClick={() => onServe(line, 1)} aria-label={`Servir 1: ${line.name}`} className="flex-1">Servir 1</Button>
            <Button variant="secondary" disabled={saving} onClick={() => onServe(line, line.quantity)} aria-label={`Servir los ${line.quantity}: ${line.name}`} className="flex-1">Servir los {line.quantity}</Button>
          </>)}
        {onCancel && <Button variant="danger" disabled={saving} onClick={() => onCancel(line)} aria-label={`Anular: ${line.name}`}>Anular</Button>}
      </div>}
    </li>)}</ul>
  </section>)}</div>;
}
