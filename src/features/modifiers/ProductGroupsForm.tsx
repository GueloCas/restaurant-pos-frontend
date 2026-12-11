import { useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Modal } from '../../components/Modal';
import { Button, cardClass, ErrorState, LoadingState, Notice } from '../../components/ui';
import { useResource } from '../../lib/useResource';
import { assignGroups, fetchModifiers } from './service';
import { modifierError } from './model';
import type { Product } from '../catalog/service';

type Data = Awaited<ReturnType<typeof fetchModifiers>>;

/** Elige qué grupos de opciones se ofrecen al agregar un producto. */
export function ProductGroupsForm({ tenantId, product, onClose, onSaved }: { tenantId: string; product: Product; onClose: () => void; onSaved: () => void }) {
  const modifiers = useResource(tenantId, (signal, id) => fetchModifiers(id, signal));
  return <Modal title={`Opciones · ${product.name}`} onClose={onClose}>
    {modifiers.error ? <ErrorState message="No pudimos consultar los grupos." onRetry={modifiers.reload} />
      : !modifiers.data ? <LoadingState>Cargando opciones…</LoadingState>
        : <GroupsChecklist data={modifiers.data} product={product} onClose={onClose} onSaved={onSaved} />}
  </Modal>;
}

function GroupsChecklist({ data, product, onClose, onSaved }: { data: Data; product: Product; onClose: () => void; onSaved: () => void }) {
  const original = data.links.filter(link => link.product_id === product.id).map(link => link.modifier_group_id);
  const [selected, setSelected] = useState<string[]>(original);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const busy = useRef(false);
  const availableOptions = (groupId: string) => data.options.filter(option => option.group_id === groupId && option.is_available === true).length;
  const valid = data.groups.filter(group => selected.includes(group.id)).every(group => availableOptions(group.id) >= group.min_selections);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!valid || busy.current) return;
    busy.current = true; setSaving(true); setError('');
    try { await assignGroups(product.id, selected, original); onSaved(); }
    catch (failure) { setError(modifierError(failure)); }
    finally { busy.current = false; setSaving(false); }
  };
  return <form onSubmit={submit}><fieldset disabled={saving} className="m-0 flex min-w-0 flex-col gap-stack border-0 p-0">
    <p className="m-0 text-muted">Selecciona los grupos que se ofrecerán al agregar este producto a un pedido.</p>
    {!data.groups.length && <p className="m-0 text-sm text-muted">Aún no hay grupos. Crea uno y agrega sus opciones para comenzar.</p>}
    {data.groups.map(group => {
      const available = availableOptions(group.id);
      return <label key={group.id} className={`${cardClass} flex min-h-control cursor-pointer items-start gap-3 p-3`}>
        <input type="checkbox" checked={selected.includes(group.id)} onChange={event => setSelected(current => event.target.checked ? [...current, group.id] : current.filter(id => id !== group.id))} className="mt-1 size-5" />
        <span><span className="block font-semibold">{group.name}</span>
          <span className="block text-sm text-muted">{group.min_selections ? `Obligatorio · Mínimo ${group.min_selections}` : 'Opcional'} · Máximo {group.max_selections} · {available} disponibles</span>
          {available < group.min_selections && <span className="block text-sm text-warning">Faltan opciones disponibles para asignar este grupo.</span>}</span>
      </label>;
    })}
    <Link to="?tab=opciones" className="inline-flex min-h-control items-center font-semibold underline">Administrar grupos y opciones</Link>
    <p className="m-0 text-sm text-muted">Las comandas enviadas conservan sus opciones. Los pedidos pendientes deberán cumplir la nueva configuración antes del envío.</p>
    {error && <Notice tone="danger">{error}</Notice>}
    <div className="flex flex-wrap justify-end gap-3"><Button onClick={onClose}>Cancelar</Button><Button type="submit" variant="primary" disabled={saving || !valid}>{saving ? 'Guardando…' : 'Guardar grupos del producto'}</Button></div>
  </fieldset></form>;
}
