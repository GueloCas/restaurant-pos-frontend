import { useState } from 'react';
import { SquarePen } from 'lucide-react';
import { buttonClass, cardClass, Chips, EmptyState, fieldClass, figureClass } from '../../../components/ui';
import { money } from '../../../lib/format';
import type { Catalog, Product } from '../../catalog/service';
import { filterProducts } from '../model';

interface Props {
  catalog: Catalog;
  disabled?: boolean;
  /** Sin onSelect la carta es solo de consulta. */
  onSelect?: (product: Product) => void;
  /** Cantidad y nota de un producto sin opciones, que al tocarlo se agrega directo. */
  onDetails?: (product: Product) => void;
  hasOptions?: (productId: string) => boolean;
}

export function MenuPicker({ catalog, disabled = false, onSelect, onDetails, hasOptions }: Props) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const products = filterProducts(catalog.products, search, category);
  return <div className="flex min-w-0 flex-col gap-stack">
    <input type="search" aria-label="Buscar en la carta" placeholder="Buscar en la carta" value={search} onChange={event => setSearch(event.target.value)} className={fieldClass} />
    <Chips label="Categorías" value={category} onChange={setCategory} items={[{ value: '', label: 'Todas' }, ...catalog.categories.map(item => ({ value: item.id, label: item.name }))]} />
    {!products.length ? <EmptyState title="No hay productos con estos filtros" /> : <ul className={`${cardClass} m-0 list-none divide-y divide-border-soft p-0`}>{products.map(product => {
      const available = product.is_available === true;
      const options = hasOptions?.(product.id) ?? false;
      const content = <>
        <span className="min-w-0 flex-1">
          <span className={`block break-words font-semibold ${available ? '' : 'text-muted'}`}>{product.name}</span>
          {!available ? <span className="block text-xs font-bold uppercase tracking-wide text-danger">Agotado</span> : options && <span className="block text-sm text-muted">Con opciones</span>}
        </span>
        <span className={`${figureClass} shrink-0 text-lg`}>{money.format(product.price)}</span>
      </>;
      return <li key={product.id} className="flex items-stretch">
        {onSelect
          ? <button type="button" disabled={disabled || !available} onClick={() => onSelect(product)} className="flex min-h-row min-w-0 flex-1 cursor-pointer items-center gap-3 px-pad py-2 text-left enabled:hover:bg-primary-soft disabled:cursor-not-allowed disabled:opacity-60">{content}</button>
          : <div className="flex min-h-row min-w-0 flex-1 items-center gap-3 px-pad py-2">{content}</div>}
        {onDetails && available && !options && <button type="button" disabled={disabled} onClick={() => onDetails(product)} aria-label={`Cantidad y nota para ${product.name}`} className={buttonClass('ghost', 'md', 'my-2 mr-2 min-w-control px-0!')}><SquarePen aria-hidden="true" className="size-5" /></button>}
      </li>;
    })}</ul>}
  </div>;
}
