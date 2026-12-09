import { buttonClass } from './styles';

export interface ChipItem<T extends string> { value: T; label: string }

/** Filtro de una opción en una fila que se desliza en horizontal sin mover la página. */
export function Chips<T extends string>({ label, items, value, onChange }: { label: string; items: ChipItem<T>[]; value: T; onChange: (value: T) => void }) {
  return <div role="group" aria-label={label} className="flex min-w-0 gap-2 overflow-x-auto p-1">
    {items.map(item => <button key={item.value} type="button" aria-pressed={item.value === value} onClick={() => onChange(item.value)}
      className={buttonClass(item.value === value ? 'primary' : 'soft', 'md', 'min-w-control shrink-0 whitespace-nowrap')}>{item.label}</button>)}
  </div>;
}
