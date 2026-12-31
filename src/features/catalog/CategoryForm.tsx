import { useRef, useState, type FormEvent } from 'react';
import { Modal } from '../../components/Modal';
import { Button, Field, fieldClass, Notice } from '../../components/ui';
import { saveCategory, type Category, type CategoryInput } from './service';
import { catalogError, validCatalogName, validCategoryOrder } from './model';
import { newId } from '../../lib/id';

/** Crea una categoría o edita la que se le pasa. `nextOrder` es el orden sugerido para una nueva. */
export function CategoryForm({ tenantId, category, nextOrder = 0, onClose, onSaved }: { tenantId: string; category?: Category; nextOrder?: number; onClose: () => void; onSaved: () => void }) {
  const [id] = useState(() => category?.id ?? newId());
  const [name, setName] = useState(category?.name ?? '');
  const [destination, setDestination] = useState<CategoryInput['print_destination']>(category?.print_destination === 'BAR' ? 'BAR' : 'KITCHEN');
  const [order, setOrder] = useState(String(category?.sort_order ?? nextOrder));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const busy = useRef(false);
  const valid = validCatalogName(name) && order.trim() !== '' && validCategoryOrder(Number(order));
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!valid || busy.current) return;
    busy.current = true; setSaving(true); setError('');
    try { await saveCategory(tenantId, id, { name, print_destination: destination, sort_order: Number(order) }, category); onSaved(); }
    catch (failure) { setError(catalogError(failure)); }
    finally { busy.current = false; setSaving(false); }
  };
  return <Modal title={category ? 'Editar categoría' : 'Nueva categoría'} busy={saving} onClose={onClose}>
    <form onSubmit={submit}><fieldset disabled={saving} className="m-0 flex min-w-0 flex-col gap-stack border-0 p-0">
      <Field label="Nombre"><input value={name} onChange={event => setName(event.target.value)} required maxLength={100} className={fieldClass} /></Field>
      <Field label="Destino de las comandas" hint="Se aplica a los nuevos envíos de productos de esta categoría.">
        <select value={destination} onChange={event => setDestination(event.target.value as CategoryInput['print_destination'])} className={fieldClass}><option value="KITCHEN">Cocina</option><option value="BAR">Barra</option></select>
      </Field>
      <Field label="Orden en la carta" hint="Las categorías con número menor aparecen primero."><input type="number" min="0" max="2147483647" step="1" required value={order} onChange={event => setOrder(event.target.value)} className={fieldClass} /></Field>
      {error && <Notice tone="danger">{error}</Notice>}
      <div className="flex flex-wrap justify-end gap-3"><Button onClick={onClose}>Cancelar</Button><Button type="submit" variant="primary" disabled={saving || !valid}>{saving ? 'Guardando…' : category ? 'Guardar cambios' : 'Crear categoría'}</Button></div>
    </fieldset></form>
  </Modal>;
}
