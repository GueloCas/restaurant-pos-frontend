import type { ReactNode } from 'react';
import { cardClass, figureClass, labelClass } from './styles';

/** Indicador con etiqueta pequeña sobre un valor grande; cifras tabulares para que no salten al cambiar. */
export function StatTile({ label, value, hint }: { label: ReactNode; value: ReactNode; hint?: ReactNode }) {
  return <div className={`${cardClass} flex flex-col gap-1 p-pad`}>
    <span className={labelClass}>{label}</span>
    <span className={`${figureClass} text-figure`}>{value}</span>
    {hint && <span className="text-sm text-muted">{hint}</span>}
  </div>;
}
