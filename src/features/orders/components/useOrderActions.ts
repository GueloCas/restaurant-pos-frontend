import { useRef, useState } from 'react';
import type { Product } from '../../catalog/service';
import { markOwnAction } from '../notices';
import { orderError, type LineView, type OrderAction } from '../model';
import { addOrderItem, changeQuantity, markItemServed, removePendingItem, sendOrderItems, type OrderLine } from '../service';
import type { ItemChoice } from './ModifierSheet';
import { newId } from '../../../lib/id';

/**
 * Acciones sobre un pedido abierto, con un solo candado contra doble clic.
 * Agregar y enviar conservan su identificador mientras no se confirmen, así un reintento no duplica.
 */
export function useOrderActions(tenantId: string, orderId: string, lines: OrderLine[], onDone: (message: string) => void) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const busy = useRef(false);
  const addAttempt = useRef<{ fingerprint: string; id: string } | null>(null);
  const sendAttempt = useRef<{ fingerprint: string; id: string } | null>(null);

  const perform = async (kind: OrderAction, action: () => Promise<void>, success: string) => {
    if (busy.current) return false;
    busy.current = true; setSaving(true); setError('');
    try { await action(); onDone(success); return true; }
    catch (failure) { setError(orderError(kind, failure)); return false; }
    finally { busy.current = false; setSaving(false); }
  };

  return {
    saving,
    error,
    clearError: () => setError(''),
    add: (product: Product, choice: ItemChoice) => {
      const fingerprint = JSON.stringify({ orderId, productId: product.id, ...choice });
      const previous = addAttempt.current;
      // Si el intento anterior ya aparece en el pedido, este es un producto nuevo.
      const reuse = previous?.fingerprint === fingerprint && !lines.some(line => line.id === previous.id);
      const itemId = reuse ? previous.id : newId();
      addAttempt.current = { fingerprint, id: itemId };
      return perform('add', async () => {
        await addOrderItem({ orderId, productId: product.id, itemId, ...choice });
        addAttempt.current = null;
      }, `Agregado: ${choice.quantity} × ${product.name}.`);
    },
    setQuantity: (line: LineView, quantity: number) => perform('change', () => changeQuantity(tenantId, orderId, line.id, quantity), `${line.name}: cantidad ${quantity}.`),
    remove: (line: LineView) => perform('change', () => removePendingItem(tenantId, orderId, line.id), `${line.name} se quitó del pedido.`),
    serve: (line: LineView) => perform('serve', () => markItemServed(tenantId, orderId, line.id), `${line.name} quedó como servido.`),
    send: (ids: string[]) => {
      if (!ids.length) return Promise.resolve(false);
      const sorted = [...ids].sort();
      const fingerprint = JSON.stringify(sorted);
      const requestId = sendAttempt.current?.fingerprint === fingerprint ? sendAttempt.current.id : newId();
      sendAttempt.current = { fingerprint, id: requestId };
      return perform('send', async () => {
        // La señal en vivo puede llegar antes que la respuesta: se anota antes, para que este equipo no se avise a sí mismo.
        const undo = markOwnAction('sent', orderId);
        try { await sendOrderItems(orderId, requestId, sorted); } catch (failure) { undo(); throw failure; }
      }, 'Pedido enviado a cocina/barra.');
    },
  };
}
