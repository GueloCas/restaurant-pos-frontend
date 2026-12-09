import type { ReactNode } from 'react';
import { Button } from './Button';
import { cardClass } from './styles';

export function LoadingState({ children = 'Cargando…' }: { children?: ReactNode }) {
  return <p role="status" className={`${cardClass} p-12 text-center text-sm text-muted`}>{children}</p>;
}

export function ErrorState({ title = 'No pudimos cargar la información', message, onRetry }: { title?: ReactNode; message: ReactNode; onRetry?: () => void }) {
  return <section role="alert" className={`${cardClass} border-danger p-8`}>
    <h2 className="m-0 mb-3 text-lg">{title}</h2>
    <p className="mb-5 text-sm text-muted">{message}</p>
    {onRetry && <Button variant="primary" onClick={onRetry}>Reintentar</Button>}
  </section>;
}

export function EmptyState({ title, description, action }: { title: ReactNode; description?: ReactNode; action?: ReactNode }) {
  return <section className="rounded-2xl border border-dashed border-field bg-surface p-10 text-center">
    <h2 className="text-lg">{title}</h2>
    {description && <p className="text-sm text-muted">{description}</p>}
    {action && <div className="mt-4 flex justify-center">{action}</div>}
  </section>;
}
