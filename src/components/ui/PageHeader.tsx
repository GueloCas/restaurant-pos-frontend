import type { ReactNode } from 'react';
import { labelClass } from './styles';

/** Título con una línea de estado debajo. `eyebrow` es el contexto de esa línea; nunca va sobre el título. */
export function PageHeader({ eyebrow, title, description, actions }: { eyebrow?: ReactNode; title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return <div className="mb-stack flex flex-wrap items-end justify-between gap-4">
    <div>
      <h1 className="m-0 text-title">{title}</h1>
      {(eyebrow || description) && <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        {eyebrow && <span className={labelClass}>{eyebrow}</span>}
        {description && <p className="m-0 text-[0.9375rem] text-muted">{description}</p>}
      </div>}
    </div>
    {actions && <div className="flex flex-wrap gap-3">{actions}</div>}
  </div>;
}
