import { useRef, useState, type FormEvent } from 'react';
import { Modal } from '../../components/Modal';
import { Button, Field, fieldClass, Notice } from '../../components/ui';
import { saveDiningTable, type DiningTable } from './service';
import { tableError, validTableFields } from './model';
import { newId } from '../../lib/id';

export function TableForm({ table, zones, onClose, onSaved }: { table?: DiningTable; zones: string[]; onClose: () => void; onSaved: () => void }) {
  const [id] = useState(() => table?.id ?? newId());
  const [number, setNumber] = useState(table?.table_number ?? '');
  const [zone, setZone] = useState(table?.zone ?? zones.find(value => value === 'Salón') ?? zones[0] ?? 'Salón');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const busy = useRef(false);
  const valid = validTableFields(number, zone);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!valid || busy.current) return;
    busy.current = true; setSaving(true); setError('');
    const selectedZone = zones.find(value => value.toLocaleLowerCase('es-CL') === zone.trim().toLocaleLowerCase('es-CL')) ?? zone.trim();
    try { await saveDiningTable(id, number, selectedZone, table); onSaved(); }
    catch (failure) { setError(tableError(failure)); }
    finally { busy.current = false; setSaving(false); }
  };
  return <Modal title={table ? 'Editar mesa' : 'Nueva mesa'} busy={saving} onClose={onClose}>
    <form onSubmit={submit}><fieldset disabled={saving} className="m-0 flex min-w-0 flex-col gap-stack border-0 p-0">
      <Field label="Número o identificador" hint="Debe ser único dentro del restaurante."><input value={number} onChange={event => setNumber(event.target.value)} required maxLength={20} placeholder="Por ejemplo, 5 o T3" className={fieldClass} /></Field>
      <Field label="Zona" hint="Elige una zona existente o escribe una nueva, como Terraza o Segundo piso."><input list="existing-table-zones" value={zone} onChange={event => setZone(event.target.value)} required maxLength={60} className={fieldClass} /><datalist id="existing-table-zones">{zones.map(value => <option key={value} value={value} />)}</datalist></Field>
      <p className="m-0 rounded-lg bg-background p-3 text-sm text-muted">{table ? 'El número y la zona se pueden cambiar cuando la mesa esté disponible y no tenga pedidos abiertos.' : 'La mesa se creará disponible para iniciar un servicio.'}</p>
      {error && <Notice tone="danger">{error}</Notice>}
      <div className="flex flex-wrap justify-end gap-3"><Button onClick={onClose}>Cancelar</Button><Button type="submit" variant="primary" disabled={saving || !valid}>{saving ? 'Guardando…' : 'Guardar mesa'}</Button></div>
    </fieldset></form>
  </Modal>;
}
