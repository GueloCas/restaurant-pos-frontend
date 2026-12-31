import { Minus, Plus } from 'lucide-react';
import { buttonClass, figureClass } from '../../../components/ui';

export function QuantityStepper({ name, value, max = 99, disabled, onChange }: { name: string; value: number; max?: number; disabled: boolean; onChange: (value: number) => void }) {
  const button = buttonClass('secondary', 'md', 'min-w-control px-0!');
  return <div className="flex items-center gap-2">
    <button type="button" aria-label={`Reducir cantidad de ${name}`} disabled={disabled || value <= 1} onClick={() => onChange(value - 1)} className={button}><Minus aria-hidden="true" className="size-5" /></button>
    <span aria-label={`Cantidad: ${value}`} className={`${figureClass} min-w-8 text-center text-figure`}>{value}</span>
    <button type="button" aria-label={`Aumentar cantidad de ${name}`} disabled={disabled || value >= max} onClick={() => onChange(value + 1)} className={button}><Plus aria-hidden="true" className="size-5" /></button>
  </div>;
}
