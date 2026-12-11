import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Brand } from './Brand';
import { cardClass, labelClass } from './ui';

/** Marco de las páginas públicas: marca arriba y un panel centrado sobre el fondo de la app. */
export function PublicShell({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return <div className="flex min-h-svh flex-col px-4 py-6 sm:px-8">
    <header><Link to="/" aria-label="restaurant-pos, ir al inicio" className="inline-block rounded-lg"><Brand /></Link></header>
    <main className="mx-auto flex w-full flex-1 items-center justify-center py-8">
      <div className={`w-full ${wide ? 'max-w-2xl' : 'max-w-md'}`}>{children}</div>
    </main>
  </div>;
}

/** Panel con cabecera de tablero: rótulo y línea de tinta de 2 px. */
export function PublicPanel({ label, children }: { label: string; children: ReactNode }) {
  return <section className={`${cardClass} overflow-hidden`}>
    <p className={`m-0 border-b-2 border-foreground px-6 py-3 ${labelClass}`}>{label}</p>
    <div className="p-6 sm:p-8">{children}</div>
  </section>;
}
