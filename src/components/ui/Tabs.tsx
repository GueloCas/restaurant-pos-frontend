import { useRef, type KeyboardEvent } from 'react';

export interface TabItem<T extends string> { value: T; label: string }

/**
 * Pestañas accesibles (patrón WAI-ARIA tablist): flechas izquierda/derecha, Inicio y Fin mueven el foco y
 * seleccionan. Quien la usa crea el id con useId() y lo pasa también a tabPanelProps(id, value) en el panel.
 */
export function Tabs<T extends string>({ id, label, items, value, onChange }: { id: string; label: string; items: TabItem<T>[]; value: T; onChange: (value: T) => void }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const move = (event: KeyboardEvent, index: number) => {
    const last = items.length - 1;
    const next = event.key === 'ArrowRight' ? (index === last ? 0 : index + 1) : event.key === 'ArrowLeft' ? (index === 0 ? last : index - 1) : event.key === 'Home' ? 0 : event.key === 'End' ? last : null;
    if (next === null) return;
    event.preventDefault();
    refs.current[next]?.focus();
    onChange(items[next].value);
  };
  return <div role="tablist" aria-label={label} className="mb-6 flex flex-wrap gap-2 border-b border-border">
    {items.map((item, index) => {
      const selected = item.value === value;
      return <button key={item.value} ref={element => { refs.current[index] = element; }} type="button" role="tab" id={`${id}-tab-${item.value}`} aria-selected={selected} aria-controls={`${id}-panel-${item.value}`} tabIndex={selected ? 0 : -1} onKeyDown={event => move(event, index)} onClick={() => onChange(item.value)}
        className={`-mb-px min-h-control cursor-pointer border-b-[3px] px-4 py-2 text-[0.9375rem] font-semibold transition-colors ${selected ? 'border-foreground text-foreground' : 'border-transparent text-muted hover:text-foreground'}`}>{item.label}</button>;
    })}
  </div>;
}
