import { useEffect, useId, useRef, type ReactNode } from 'react';

const placement = {
  center: 'm-auto max-h-[90svh] w-[calc(100%_-_2rem)] max-w-xl rounded-2xl border p-6 sm:p-8',
  /** Hoja inferior para el celular. Sin relleno inferior: el contenido puede fijar ahí su botón. */
  sheet: 'mx-auto mt-auto mb-0 max-h-[90svh] w-full max-w-xl rounded-t-2xl border-x border-t px-4 pt-4 pb-0',
} as const;

export function Modal({ title, children, busy = false, sheet = false, onClose }: { title: string; children: ReactNode; busy?: boolean; sheet?: boolean; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { element?.close(); document.body.style.overflow = overflow; };
  }, []);
  return <dialog ref={dialog} aria-labelledby={headingId} onCancel={event => { event.preventDefault(); if (!busy) onClose(); }} className={`${placement[sheet ? 'sheet' : 'center']} overflow-y-auto border-border bg-surface text-foreground shadow-xl backdrop:bg-foreground/40`}>
    <div className={`flex items-center justify-between gap-4 ${sheet ? 'mb-4' : 'mb-6'}`}><h2 id={headingId} className="m-0 text-xl">{title}</h2><button type="button" disabled={busy} onClick={onClose} aria-label="Cerrar ventana" className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-xl text-xl text-muted hover:bg-background disabled:opacity-50">×</button></div>
    {children}
  </dialog>;
}
