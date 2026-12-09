import { Badge, Button, cardClass, figureClass, type Tone } from '../../../components/ui';
import { money } from '../../../lib/format';
import type { LineView } from '../model';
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
  onServe?: (line: LineView) => void;
}

export function SentItemsList({ lines, saving, includePending, onServe }: Props) {
  const visible = groups.filter(group => includePending || group.key !== 'PENDING')
    .map(group => ({ ...group, lines: lines.filter(group.matches) }))
    .filter(group => group.lines.length);
  if (!visible.length) return <p className={`${cardClass} m-0 p-pad text-sm text-muted`}>{lines.length ? 'Todavía no hay productos enviados.' : 'El pedido no tiene productos.'}</p>;
  return <div className="flex flex-col gap-stack">{visible.map(group => <section key={group.key} aria-label={group.title} className={cardClass}>
    <h3 className="m-0 flex items-center justify-between gap-3 border-b-2 border-foreground px-pad py-2 text-base"><Badge tone={group.tone}>{group.title}</Badge><span className="tabular-nums text-muted">{group.lines.length}</span></h3>
    <ul className="m-0 list-none divide-y divide-border-soft p-0">{group.lines.map(line => <li key={line.id} className="px-pad py-3">
      <div className={`flex justify-between gap-3 ${line.cancelled ? 'text-muted line-through' : ''}`}><span className="min-w-0 break-words font-semibold">{line.quantity} × {line.name}</span><span className={`${figureClass} shrink-0`}>{money.format(line.total)}</span></div>
      <LineDetails line={line} />
      {onServe && group.key === 'SENT' && <Button variant="secondary" disabled={saving} onClick={() => onServe(line)} aria-label={`Marcar servido: ${line.name}`} className="mt-2 w-full">Marcar servido</Button>}
    </li>)}</ul>
  </section>)}</div>;
}
