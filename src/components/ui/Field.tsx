import type { ReactNode } from 'react';

/** Campo con su rótulo: el <label> envuelve al control, así que no hace falta enlazar ids. */
export function Field({ label, hint, children, className = '' }: { label: ReactNode; hint?: ReactNode; children: ReactNode; className?: string }) {
  return <label className={`block ${className}`.trim()}>
    <span className="mb-1 block text-sm font-semibold">{label}</span>
    {children}
    {hint && <span className="mt-1 block text-sm text-muted">{hint}</span>}
  </label>;
}

/** Mensajes de un formulario: confirmación (role=status) o error (role=alert). */
export function Notice({ tone, children, className = '' }: { tone: 'success' | 'danger' | 'info' | 'warning'; children: ReactNode; className?: string }) {
  const tones = { success: 'bg-success-soft text-success', danger: 'bg-danger-soft text-danger', info: 'bg-info-soft text-info', warning: 'bg-warning-soft text-warning' } as const;
  return <p role={tone === 'danger' ? 'alert' : 'status'} className={`m-0 rounded-lg p-3 text-sm ${tones[tone]} ${className}`.trim()}>{children}</p>;
}
