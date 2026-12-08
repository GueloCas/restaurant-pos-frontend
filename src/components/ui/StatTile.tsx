import type { ReactNode } from 'react';
import { cardClass } from './styles';

/** Indicador con etiqueta y valor; el valor usa cifras tabulares para que no salten al cambiar. */
export function StatTile({ label, value, hint }: { label: ReactNode; value: ReactNode; hint?: ReactNode }) {
  return <div className={`${cardClass} flex flex-col gap-2 p-5`}>
    <span className="text-xs text-muted">{label}</span>
    <span className="text-2xl font-semibold tabular-nums">{value}</span>
    {hint && <span className="text-xs text-muted">{hint}</span>}
  </div>;
}
