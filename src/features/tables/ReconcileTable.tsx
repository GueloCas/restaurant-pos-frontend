import { useRef, useState } from 'react';
import { Modal } from '../../components/Modal';
import { Button, Notice } from '../../components/ui';
import { reconcileDiningTable } from './service';
import { tableError, tableState } from './model';

export function ReconcileTable({ tableId, onSaved, className = 'mt-4' }: { tableId: string; onSaved: (status: string) => void; className?: string }) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const busy = useRef(false);
  const reconcile = async () => {
    if (busy.current) return;
    busy.current = true; setSaving(true); setError('');
    try { const status = await reconcileDiningTable(tableId); setOpen(false); onSaved(`Estado verificado: ${tableState(status).label.toLowerCase()}.`); }
    catch (failure) { setError(tableError(failure)); }
    finally { busy.current = false; setSaving(false); }
  };
  return <>
    <Button onClick={() => { setOpen(true); setError(''); }} className={className}>Revisar y corregir estado</Button>
    {open && <Modal title="Revisar estado de la mesa" busy={saving} onClose={() => setOpen(false)}>
      <p className="mt-0 text-muted">Se comprobarán los pedidos abiertos. La mesa quedará disponible si no hay ninguno, u ocupada si tiene un pedido activo. Una solicitud de cuenta vigente se conservará.</p>
      {error && <Notice tone="danger" className="mb-4">{error}</Notice>}
      <div className="flex flex-wrap justify-end gap-3"><Button disabled={saving} onClick={() => setOpen(false)}>Cancelar</Button><Button variant="primary" disabled={saving} onClick={reconcile}>{saving ? 'Verificando…' : 'Verificar y sincronizar'}</Button></div>
    </Modal>}
  </>;
}
