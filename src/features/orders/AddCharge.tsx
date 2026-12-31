import { useRef, useState, type FormEvent } from 'react';
import { Modal } from '../../components/Modal';
import { Button, Chips, fieldClass } from '../../components/ui';
import { newId } from '../../lib/id';
import { orderError } from './model';
import { markOwnAction } from './notices';
import { addCustomCharge } from './service';
import { QuantityStepper } from './components/QuantityStepper';

const destinations = [{ value: 'none', label: 'Solo cobrar' }, { value: 'KITCHEN', label: 'Cocina' }, { value: 'BAR', label: 'Barra' }] as const;
type Destination = typeof destinations[number]['value'];

/** Botón y formulario para cobrar algo que no está en la carta. */
export function AddCharge({ orderId, onAdded }: { orderId: string; onAdded: () => void }) {
  const [open, setOpen] = useState(false);
  return <>
    <Button onClick={() => setOpen(true)}>Agregar cargo</Button>
    {open && <ChargeForm orderId={orderId} onClose={() => setOpen(false)} onAdded={onAdded} />}
  </>;
}

function ChargeForm({ orderId, onClose, onAdded }: { orderId: string; onClose: () => void; onAdded: () => void }) {
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [destination, setDestination] = useState<Destination>('none');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const busy = useRef(false);
  // El mismo id en un reintento, para no cobrar dos veces.
  const [itemId] = useState(newId);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy.current || !name.trim()) return;
    busy.current = true; setSaving(true); setError('');
    const undo = destination === 'none' ? undefined : markOwnAction('sent', orderId);
    try {
      await addCustomCharge({ orderId, itemId, name, price: Number(price), quantity, destination: destination === 'none' ? null : destination });
      onClose(); onAdded();
    }
    catch (failure) { undo?.(); setError(orderError('change', failure)); }
    finally { busy.current = false; setSaving(false); }
  };
  return <Modal title="Agregar cargo" busy={saving} onClose={onClose}>
    <form onSubmit={submit} className="flex flex-col gap-4">
      <label className="block text-sm font-medium">Descripción
        <input value={name} maxLength={60} required disabled={saving} onChange={event => setName(event.target.value)} placeholder="Ej.: descorche" className={`${fieldClass} mt-2 font-normal`} />
      </label>
      <label className="block text-sm font-medium">Precio unitario (CLP)
        <input type="number" inputMode="numeric" min="1" max="10000000" step="1" value={price} required disabled={saving} onChange={event => setPrice(event.target.value)} className={`${fieldClass} mt-2 font-normal`} />
      </label>
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium">Cantidad</span>
        <QuantityStepper name="unidades del cargo" value={quantity} disabled={saving} onChange={setQuantity} />
      </div>
      <div>
        <p className="m-0 mb-1 text-sm font-medium">Comanda</p>
        <Chips<Destination> wrap label="Comanda" value={destination} onChange={setDestination} items={[...destinations]} />
      </div>
      {error && <p role="alert" className="m-0 rounded-xl bg-danger-soft p-4 text-sm text-danger">{error}</p>}
      <div className="flex flex-wrap justify-end gap-3">
        <Button disabled={saving} onClick={onClose}>Volver</Button>
        <Button type="submit" variant="primary" disabled={saving}>{saving ? 'Agregando…' : 'Agregar a la cuenta'}</Button>
      </div>
    </form>
  </Modal>;
}
