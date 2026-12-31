import { useRef, useState, type FormEvent } from 'react';
import { Modal } from '../../components/Modal';
import { Button, Field, fieldClass, Notice } from '../../components/ui';
import { validCatalogName, validCatalogPrice } from '../catalog/model';
import { saveGroup, saveOption, type Group, type Option } from './service';
import { modifierError, validSelectionLimits } from './model';
import { newId } from '../../lib/id';

export type ModifierEditor = { kind: 'group'; group?: Group } | { kind: 'option'; group: Group; option?: Option };
export function ModifierForm({ tenantId, editor, onClose, onSaved }: { tenantId: string; editor: ModifierEditor; onClose: () => void; onSaved: () => void }) {
  const previous = editor.kind === 'group' ? editor.group : editor.option;
  const [id] = useState(() => previous?.id ?? newId());
  const [name, setName] = useState(previous?.name ?? '');
  const [min, setMin] = useState(String(editor.kind === 'group' ? editor.group?.min_selections ?? 0 : 0));
  const [max, setMax] = useState(String(editor.kind === 'group' ? editor.group?.max_selections ?? 1 : 1));
  const [price, setPrice] = useState(String(editor.kind === 'option' ? editor.option?.extra_price ?? 0 : 0));
  const [available, setAvailable] = useState(editor.kind === 'option' && editor.option ? editor.option.is_available === true : true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const busy = useRef(false);
  const valid = validCatalogName(name) && (editor.kind === 'group' ? min.trim() !== '' && max.trim() !== '' && validSelectionLimits(Number(min), Number(max)) : price.trim() !== '' && validCatalogPrice(Number(price)));
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!valid || busy.current) return;
    busy.current = true; setSaving(true); setError('');
    try {
      if (editor.kind === 'group') await saveGroup(tenantId, id, { name, min_selections: Number(min), max_selections: Number(max) }, editor.group);
      else await saveOption(tenantId, id, editor.group.id, { name, extra_price: Number(price), is_available: available }, editor.option);
      onSaved();
    } catch (failure) { setError(modifierError(failure)); }
    finally { busy.current = false; setSaving(false); }
  };
  return <Modal title={editor.kind === 'group' ? previous ? 'Editar grupo' : 'Nuevo grupo' : previous ? 'Editar opción' : `Nueva opción · ${editor.group.name}`} busy={saving} onClose={onClose}>
    <form onSubmit={submit}><fieldset disabled={saving} className="m-0 flex min-w-0 flex-col gap-stack border-0 p-0">
      <Field label="Nombre"><input required maxLength={100} value={name} onChange={event => setName(event.target.value)} className={fieldClass} /></Field>
      {editor.kind === 'group' ? <>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Mínimo a elegir"><input type="number" min="0" max="99" step="1" required value={min} onChange={event => setMin(event.target.value)} className={fieldClass} /></Field>
          <Field label="Máximo a elegir"><input type="number" min="1" max="99" step="1" required value={max} onChange={event => setMax(event.target.value)} className={fieldClass} /></Field>
        </div>
        <p className="m-0 text-sm text-muted">Mínimo 0: grupo opcional. Mínimo 1 o más: elección obligatoria. El máximo debe ser igual o mayor al mínimo.</p>
      </> : <>
        <Field label="Precio adicional por unidad (CLP)"><input type="number" min="0" max="1000000000" step="1" required value={price} onChange={event => setPrice(event.target.value)} className={fieldClass} /></Field>
        <label className="flex min-h-control cursor-pointer items-center gap-3"><input type="checkbox" checked={available} onChange={event => setAvailable(event.target.checked)} className="size-5" />Opción disponible</label>
      </>}
      <p className="m-0 rounded-lg bg-background p-3 text-sm text-muted">Los cambios se aplican a los productos que comparten este grupo. Revisa las selecciones de los pedidos pendientes antes de enviarlos.</p>
      {error && <Notice tone="danger">{error}</Notice>}
      <div className="flex flex-wrap justify-end gap-3"><Button onClick={onClose}>Cancelar</Button><Button type="submit" variant="primary" disabled={saving || !valid}>{saving ? 'Guardando…' : 'Guardar'}</Button></div>
    </fieldset></form>
  </Modal>;
}
