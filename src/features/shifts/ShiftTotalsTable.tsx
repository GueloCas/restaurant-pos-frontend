import { figureClass, labelClass } from '../../components/ui';
import { money } from '../../lib/format';
import { methods } from '../payments/service';
import type { ShiftTotals } from './service';

/** Detalle de un turno por medio de pago. */
export function ShiftTotalsTable({ totals }: { totals: ShiftTotals }) {
  // En el celular las cuatro columnas caben con menos margen y letra más chica.
  const side = 'first:pl-3 last:pr-3 sm:first:pl-pad sm:last:pr-pad';
  const head = `px-1 py-2 sm:px-2 ${side}`;
  const cell = `${figureClass} px-1 py-3 text-right sm:px-2 ${side}`;
  return <>
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left max-sm:text-sm">
        <caption className="sr-only">Cobros, devoluciones y propinas por medio de pago</caption>
        <thead><tr className={`border-b-2 border-foreground ${labelClass} max-sm:tracking-normal`}><th className={head}>Medio</th><th className={`${head} text-right`}>Cobros</th><th className={`${head} text-right`}>Devuelto</th><th className={`${head} text-right`}>Propinas</th></tr></thead>
        <tbody>{totals.methods.map(item => <tr key={item.method} className="border-b border-border-soft">
          <th className={`${side} px-1 py-3 font-semibold sm:px-2`}>{methods[item.method as keyof typeof methods] ?? item.method}</th>
          <td className={cell}>{money.format(item.collected)}</td><td className={cell}>{money.format(item.refunded)}</td><td className={cell}>{money.format(item.tips)}</td>
        </tr>)}</tbody>
      </table>
    </div>
    <p className="m-0 px-pad py-3 text-sm text-muted">Ingresos de efectivo: {money.format(totals.cash_in ?? 0)} · Retiros: {money.format(totals.cash_out ?? 0)}. Los cobros incluyen propinas. Propinas devueltas en este turno: {money.format(totals.refunded_tips)}. Las devoluciones cuentan en el turno en que se registran.</p>
  </>;
}
