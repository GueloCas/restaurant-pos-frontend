import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { buttonClass, cardClass, type ButtonVariant } from '../components/ui/styles';

const positions = {
  'down-left': 'top-full left-0 mt-2',
  'down-right': 'top-full right-0 mt-2',
  'up-left': 'bottom-full left-0 mb-2',
  /** Al costado del menú compacto de Caja. */
  side: 'bottom-0 left-full ml-2',
} as const;

export type DropdownPosition = keyof typeof positions;

/** Botón que despliega un panel. Se cierra con Escape, al tocar fuera, al salir con el foco y al navegar. */
export function Dropdown({ label, trigger, children, position, variant = 'ghost', className = '', triggerClassName = '' }: {
  label: string; trigger: ReactNode; children: ReactNode; position: DropdownPosition; variant?: ButtonVariant; className?: string; triggerClassName?: string;
}) {
  const location = useLocation();
  // Se recuerda en qué entrada del historial se abrió: al navegar deja de coincidir y queda cerrado.
  const [openedAt, setOpenedAt] = useState<string | null>(null);
  const open = openedAt === location.key;
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpenedAt(null); };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setOpenedAt(null);
      button.current?.focus();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, [open]);
  return <div ref={root} className={`relative ${className}`} onBlur={event => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpenedAt(null); }}>
    <button ref={button} type="button" aria-label={label} aria-expanded={open} aria-controls={open ? panelId : undefined} onClick={() => setOpenedAt(open ? null : location.key)} className={buttonClass(variant, 'md', `no-underline! ${triggerClassName}`)}>{trigger}</button>
    {open && <div id={panelId} className={`${cardClass} absolute z-30 w-60 max-w-[calc(100vw_-_2rem)] p-2 text-left shadow-lg ${positions[position]}`}>{children}</div>}
  </div>;
}
