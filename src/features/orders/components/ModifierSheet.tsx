import { useState, type FormEvent } from 'react';
import { Modal } from '../../../components/Modal';
import { Button, fieldClass, labelClass } from '../../../components/ui';
import { money } from '../../../lib/format';
import type { Product } from '../../catalog/service';
import { estimatedTotal, toggleModifier, validQuantity, validSelection } from '../model';
import type { Modifier, ModifierGroup } from '../service';
import { QuantityStepper } from './QuantityStepper';

export interface ItemChoice { quantity: number; notes: string; modifierIds: string[] }

interface Props {
  product: Product;
  groups: ModifierGroup[];
  modifiers: Modifier[];
  saving: boolean;
  error: string;
  onAdd: (choice: ItemChoice) => void;
  onClose: () => void;
}

export function ModifierSheet({ product, groups, modifiers, saving, error, onAdd, onClose }: Props) {
  const [selected, setSelected] = useState<string[]>([]);
  const [quantity, setQuantity] = useState(1);
  const [notes, setNotes] = useState('');
  const complete = validSelection(groups, modifiers, selected);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (complete && validQuantity(quantity)) onAdd({ quantity, notes, modifierIds: [...selected].sort() });
  };
  return <Modal sheet title={product.name} busy={saving} onClose={onClose}>
    <form onSubmit={submit}>
      <fieldset disabled={saving} className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
        {groups.map(group => {
          const options = modifiers.filter(modifier => modifier.group_id === group.id);
          const count = options.filter(option => selected.includes(option.id)).length;
          const radio = group.min_selections === 1 && group.max_selections === 1;
          return <fieldset key={group.id} className="m-0 min-w-0 rounded-lg border border-border p-3">
            <legend className="px-1 font-semibold">{group.name}</legend>
            <p className={`m-0 mb-1 ${labelClass}`}>{group.min_selections > 0 ? `Obligatorio · elige ${group.min_selections === group.max_selections ? group.min_selections : `de ${group.min_selections} a ${group.max_selections}`}` : `Opcional · máximo ${group.max_selections}`}</p>
            {options.map(option => {
              const checked = selected.includes(option.id);
              const available = option.is_available === true;
              const full = !checked && group.max_selections > 1 && count >= group.max_selections;
              return <label key={option.id} className={`flex min-h-control items-center gap-3 ${available && !full ? 'cursor-pointer' : 'text-muted'}`}>
                <input type={radio ? 'radio' : 'checkbox'} name={group.id} checked={checked} disabled={!available || full} onChange={() => setSelected(current => toggleModifier(current, option.id, group, modifiers))} className="size-5 shrink-0 accent-primary" />
                <span className="min-w-0 flex-1 break-words">{option.name}{!available && ' · Agotado'}</span>
                {option.extra_price > 0 && <span className="shrink-0 tabular-nums">+{money.format(option.extra_price)}</span>}
              </label>;
            })}
          </fieldset>;
        })}
        <div className="flex items-center justify-between gap-3"><span className="font-semibold">Cantidad</span><QuantityStepper name={product.name} value={quantity} disabled={saving} onChange={setQuantity} /></div>
        <label className="block font-semibold">Nota (opcional)
          <textarea value={notes} maxLength={500} rows={2} placeholder="Por ejemplo, sin sal" onChange={event => setNotes(event.target.value)} className={`${fieldClass} mt-1 font-normal`} />
        </label>
        <div className="sticky bottom-0 flex flex-col gap-2 border-t border-border bg-surface py-3">
          {error && <p role="alert" className="m-0 rounded-lg bg-danger-soft p-3 text-sm text-danger">{error}</p>}
          {!complete && <p role="status" className="m-0 text-sm text-muted">Completa las opciones obligatorias para agregar el producto.</p>}
          <Button type="submit" variant="primary" size="lg" disabled={saving || !complete} className="w-full">{saving ? 'Agregando…' : `Agregar · ${money.format(estimatedTotal(product.price, modifiers, selected, quantity))}`}</Button>
        </div>
      </fieldset>
    </form>
  </Modal>;
}
