import { useRef, useState, type FormEvent } from 'react';
import { Modal } from '../../components/Modal';
import { Button, Field, fieldClass, Notice } from '../../components/ui';
import { saveProduct, type Category, type Product } from './service';
import { catalogError, validCatalogName, validCatalogPrice } from './model';
import { newId } from '../../lib/id';

export function ProductForm({ tenantId, categories, product, onClose, onSaved }: { tenantId: string; categories: Category[]; product?: Product; onClose: () => void; onSaved: () => void }) {
  const [id] = useState(() => product?.id ?? newId());
  const [name, setName] = useState(product?.name ?? '');
  const [categoryId, setCategoryId] = useState(product?.category_id ?? categories[0]?.id ?? '');
  const [price, setPrice] = useState(product ? String(product.price) : '');
  const [available, setAvailable] = useState(product ? product.is_available === true : true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const busy = useRef(false);
  const valid = validCatalogName(name) && price.trim() !== '' && validCatalogPrice(Number(price)) && categories.some(category => category.id === categoryId);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!valid || busy.current) return;
    busy.current = true; setSaving(true); setError('');
    try { await saveProduct(tenantId, id, { name, category_id: categoryId, price: Number(price), is_available: available }, product); onSaved(); }
    catch (failure) { setError(catalogError(failure)); }
    finally { busy.current = false; setSaving(false); }
  };
  return <Modal title={product ? 'Editar producto' : 'Nuevo producto'} busy={saving} onClose={onClose}>
    <form onSubmit={submit}><fieldset disabled={saving} className="m-0 flex min-w-0 flex-col gap-stack border-0 p-0">
      <Field label="Nombre"><input value={name} onChange={event => setName(event.target.value)} required maxLength={100} className={fieldClass} /></Field>
      <Field label="Categoría" hint={categories.length ? undefined : 'Crea una categoría antes de agregar productos.'}>
        <select value={categoryId} onChange={event => setCategoryId(event.target.value)} required className={fieldClass}><option value="" disabled>Selecciona una categoría</option>{categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}</select>
      </Field>
      <Field label="Precio (CLP)"><input type="number" min="0" max="1000000000" step="1" value={price} onChange={event => setPrice(event.target.value)} required className={fieldClass} /></Field>
      <label className="flex min-h-control cursor-pointer items-center gap-3"><input type="checkbox" checked={available} onChange={event => setAvailable(event.target.checked)} className="size-5" />Disponible para pedidos</label>
      {product && <p className="m-0 text-sm text-muted">Las comandas ya enviadas conservan su precio guardado.</p>}
      {error && <Notice tone="danger">{error}</Notice>}
      <div className="flex flex-wrap justify-end gap-3"><Button onClick={onClose}>Cancelar</Button><Button type="submit" variant="primary" disabled={saving || !valid}>{saving ? 'Guardando…' : 'Guardar producto'}</Button></div>
    </fieldset></form>
  </Modal>;
}
