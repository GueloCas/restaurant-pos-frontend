import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { dateTime } from '../../lib/format';
import { destinationLabels, type Ticket } from './tickets';
import './print.css';

/**
 * Abre el diálogo de impresión del navegador con estas comandas (una por hoja) y avisa al terminar. El navegador no
 * informa si se imprimió o se canceló: la pantalla deja reimprimir.
 */
export function TicketPrint({ tickets, onDone }: { tickets: Ticket[]; onDone: (opened: boolean) => void }) {
  const started = useRef(false);
  useEffect(() => {
    // En desarrollo, React repite los efectos: sin esta marca se abrirían dos diálogos.
    if (started.current) return;
    started.current = true;
    const title = document.title;
    document.title = tickets.length === 1 ? `${destinationLabels[tickets[0].destination]} - Mesa ${tickets[0].tableNumber}` : 'Comandas';
    let opened = true;
    try { window.print(); } catch { opened = false; }
    document.title = title;
    onDone(opened);
  }, [tickets, onDone]);

  return createPortal(<div id="order-print-root">{tickets.map(ticket => <article className="order-receipt" key={ticket.id}>
    <header>
      <h2>{destinationLabels[ticket.destination]}</h2>
      <p className="receipt-table">Mesa {ticket.tableNumber}</p>
      <p>{ticket.zone}</p>
      {ticket.sentAt && <p>Enviado: {dateTime.format(new Date(ticket.sentAt))}</p>}
      <p>Comanda {ticket.id.slice(0, 8)}</p>
    </header>
    <ul>{ticket.items.filter(item => item.quantity > 0).map(item => <li key={item.id}>
      <strong>{item.quantity} × {item.name}</strong>
      {item.extras.map((extra, index) => <p className="receipt-extra" key={index}>+ {extra}</p>)}
      {item.notes && <p className="receipt-notes">Nota: {item.notes}</p>}
    </li>)}</ul>
  </article>)}</div>, document.body);
}
