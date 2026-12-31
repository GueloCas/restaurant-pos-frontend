import { useRef } from 'react';
import { X } from 'lucide-react';
import { fieldClass } from './styles';

interface Props { label: string; placeholder: string; value: string; onChange: (value: string) => void; className?: string }

/** Buscador con una X para borrar, que solo aparece cuando hay algo escrito. */
export function SearchField({ label, placeholder, value, onChange, className = '' }: Props) {
  const input = useRef<HTMLInputElement>(null);
  return <span className={`relative block w-full ${className}`}>
    {/* Se oculta la X propia de algunos navegadores, para que no salgan dos. */}
    <input ref={input} type="search" aria-label={label} placeholder={placeholder} value={value} onChange={event => onChange(event.target.value)} className={`${fieldClass} pr-12 [&::-webkit-search-cancel-button]:appearance-none`} />
    {value && <button type="button" aria-label="Borrar búsqueda" onClick={() => { onChange(''); input.current?.focus(); }} className="absolute inset-y-0 right-0 grid w-11 cursor-pointer place-items-center rounded-lg text-muted hover:text-foreground"><X aria-hidden="true" className="size-5" /></button>}
  </span>;
}
