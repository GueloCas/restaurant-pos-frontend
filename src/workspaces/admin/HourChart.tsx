import { figureClass } from '../../components/ui';
import { hourBars, hourLabel } from '../../features/dashboard/model';
import type { HourSales } from '../../features/dashboard/model';
import { money } from '../../lib/format';

/** Ventas por hora en barras de CSS. Todas las horas del tramo, también las que no tuvieron cobros. */
export function HourChart({ rows }: { rows: HourSales[] }) {
  const bars = hourBars(rows);
  const max = Math.max(...bars.map(bar => bar.amount));
  const peak = max > 0 ? bars.find(bar => bar.amount === max) : undefined;
  return <div>
    <p className="m-0 mb-3 text-sm text-muted">{peak ? <>Hora más fuerte: <span className={`${figureClass} text-foreground`}>{hourLabel(peak.hour)}</span> · {money.format(peak.amount)}</> : 'No hubo cobros este día.'}</p>
    <ul aria-label="Ventas por hora" className="m-0 flex h-44 list-none items-end gap-1 p-0">
      {bars.map(bar => {
        const label = `${hourLabel(bar.hour)}: ${bar.count ? `${money.format(bar.amount)} en ${bar.count} ${bar.count === 1 ? 'cobro' : 'cobros'}` : 'sin cobros'}`;
        return <li key={bar.hour} title={label} aria-label={label} className="flex h-full min-w-0 flex-1 flex-col justify-end">
          <span aria-hidden="true" className="flex min-h-0 flex-1 items-end"><span className={`block w-full rounded-t-sm ${bar.amount ? 'bg-foreground' : 'bg-border'}`} style={{ height: bar.amount ? `${Math.max(2, (bar.amount / max) * 100)}%` : '2px' }} /></span>
          <span aria-hidden="true" className={`${figureClass} mt-1 text-center text-xs font-medium text-muted`}>{String(bar.hour).padStart(2, '0')}</span>
        </li>;
      })}
    </ul>
  </div>;
}
