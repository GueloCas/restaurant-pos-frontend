import { useState } from 'react';
import type { Product } from '../../catalog/service';
import { productGroups } from '../model';
import type { fetchOrderEditor } from '../service';
import { MenuPicker } from './MenuPicker';
import { ModifierSheet } from './ModifierSheet';
import type { useOrderActions } from './useOrderActions';

type EditorData = Awaited<ReturnType<typeof fetchOrderEditor>>;

/** Carta del pedido: sin opciones se agrega al tocar; con opciones abre la hoja. */
export function AddProducts({ data, actions, disabled }: { data: EditorData; actions: ReturnType<typeof useOrderActions>; disabled: boolean }) {
  const [productId, setProductId] = useState('');
  const product = data.catalog.products.find(item => item.id === productId);
  const groupsOf = (id: string) => productGroups(id, data.links, data.groups);
  const open = (item: Product) => { actions.clearError(); setProductId(item.id); };
  return <>
    <MenuPicker catalog={data.catalog} disabled={disabled} hasOptions={id => groupsOf(id).length > 0} onDetails={open}
      onSelect={item => { if (groupsOf(item.id).length) open(item); else void actions.add(item, { quantity: 1, notes: '', modifierIds: [] }); }} />
    {product && <ModifierSheet key={product.id} product={product} groups={groupsOf(product.id)} modifiers={data.modifiers} saving={actions.saving} error={actions.error}
      onClose={() => { actions.clearError(); setProductId(''); }}
      onAdd={choice => void actions.add(product, choice).then(added => { if (added) setProductId(''); })} />}
  </>;
}
