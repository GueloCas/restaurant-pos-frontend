import { money } from '../../../lib/format';
import type { LineView } from '../model';

export function LineDetails({ line }: { line: LineView }) {
  return <>
    {line.extras.map(extra => <p key={extra.id} className="m-0 text-sm text-muted">+ {extra.name}{extra.extra_price > 0 ? ` (${money.format(extra.extra_price)})` : ''}</p>)}
    {line.notes && <p className="m-0 whitespace-pre-wrap break-words text-sm text-muted">Nota: {line.notes}</p>}
  </>;
}
