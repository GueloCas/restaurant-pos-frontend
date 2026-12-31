import { useCallback, useState } from 'react';
import { Badge, Button, cardClass, EmptyState, ErrorState, figureClass, labelClass, LoadingState, Notice, PageHeader } from '../../../components/ui';
import { useAuth } from '../../../context/auth-context';
import { TicketPrint } from '../../../features/printing/TicketPrint';
import { markTicketPrinted } from '../../../features/printing/service';
import { destinationLabels, splitTickets, type Ticket } from '../../../features/printing/tickets';
import { fetchStaffDirectory } from '../../../features/staff/service';
import { time } from '../../../lib/format';
import { useResource } from '../../../lib/useResource';
import { useCajaTickets } from '../tickets';

export function Tickets() {
  const { profile } = useAuth();
  const tickets = useCajaTickets();
  const staff = useResource(profile?.tenant_id ?? null, signal => fetchStaffDirectory(signal));
  const [printing, setPrinting] = useState<Ticket[] | null>(null);
  const [error, setError] = useState('');
  const { reload } = tickets;

  const printed = useCallback((opened: boolean) => {
    const batch = printing ?? [];
    setPrinting(null);
    if (!opened) { setError('No pudimos abrir la impresión. Revisa la configuración de tu navegador.'); return; }
    void Promise.all(batch.map(ticket => markTicketPrinted(ticket.id)))
      .catch(() => setError('No pudimos marcar la comanda como impresa. Sigue en la lista por imprimir.'))
      .finally(reload);
  }, [printing, reload]);

  const print = (batch: Ticket[]) => { setError(''); setPrinting(batch); };
  const names = new Map(staff.data?.map(person => [person.id, person.full_name]));
  const { pending, done } = splitTickets(tickets.data ?? []);
  const card = (ticket: Ticket) => <li key={ticket.id}><TicketCard ticket={ticket} sender={ticket.sentBy ? names.get(ticket.sentBy) : undefined} disabled={printing !== null} onPrint={() => print([ticket])} /></li>;

  return <>
    <PageHeader title="Comandas" description={tickets.data ? `${pending.length} por imprimir` : undefined} />
    {error && <Notice tone="danger" className="mb-stack">{error}</Notice>}
    {tickets.error && !tickets.data ? <ErrorState message="No pudimos cargar las comandas. Revisa tu conexión." onRetry={reload} />
      : !tickets.data ? <LoadingState>Cargando comandas…</LoadingState>
        : <div className="flex flex-col gap-stack">
          <section aria-labelledby="tickets-pending">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h2 id="tickets-pending" className={`m-0 ${labelClass}`}>Por imprimir</h2>
              {pending.length > 1 && <Button disabled={printing !== null} onClick={() => print(pending)}>Imprimir las {pending.length}</Button>}
            </div>
            {pending.length ? <ul className="m-0 grid list-none gap-2 p-0 md:grid-cols-2 xl:grid-cols-3">{pending.map(card)}</ul>
              : <EmptyState title="No hay comandas por imprimir" description="Aparecen aquí cuando se envían productos a cocina o barra." />}
          </section>
          {done.length > 0 && <section aria-labelledby="tickets-done">
            <h2 id="tickets-done" className={`m-0 mb-2 ${labelClass}`}>Impresas y anuladas (últimas 24 horas)</h2>
            <ul className="m-0 grid list-none gap-2 p-0 md:grid-cols-2 xl:grid-cols-3">{done.map(card)}</ul>
          </section>}
        </div>}
    {printing && <TicketPrint tickets={printing} onDone={printed} />}
  </>;
}

function TicketCard({ ticket, sender, disabled, onPrint }: { ticket: Ticket; sender: string | undefined; disabled: boolean; onPrint: () => void }) {
  const waiting = !ticket.printed && !ticket.cancelled;
  const destination = destinationLabels[ticket.destination];
  return <article aria-label={`${destination}, mesa ${ticket.tableNumber}`} className={`${cardClass} flex h-full flex-col gap-2 p-pad`}>
    <div className="flex items-start justify-between gap-2">
      <h3 className={`${figureClass} m-0 break-words text-figure`}>Mesa {ticket.tableNumber} · {destination}</h3>
      {ticket.cancelled ? <Badge tone="danger">Anulada</Badge> : waiting && <Badge tone="attention">Por imprimir</Badge>}
    </div>
    <p className="m-0 text-sm text-muted">{[ticket.zone, ticket.sentAt && time.format(new Date(ticket.sentAt)), sender].filter(Boolean).join(' · ')}</p>
    <ul className="m-0 flex list-none flex-col gap-1 p-0">{ticket.items.map(item => <li key={item.id} className="break-words">
      <span className={`font-semibold ${item.quantity ? '' : 'text-muted line-through'}`}>{item.quantity || item.cancelledUnits} × {item.name}</span>
      {item.cancelledUnits > 0 && <span className="ml-2 text-sm font-bold text-danger">{item.quantity ? `${item.cancelledUnits} ${item.cancelledUnits === 1 ? 'anulado' : 'anulados'}` : 'Anulado'}</span>}
      {item.extras.length > 0 && <span className="block text-sm text-muted">{item.extras.join(', ')}</span>}
      {item.notes && <span className="block text-sm font-semibold">Nota: {item.notes}</span>}
    </li>)}</ul>
    {!ticket.cancelled && <Button variant={waiting ? 'primary' : 'secondary'} disabled={disabled} onClick={onPrint} className="mt-auto w-full">{waiting ? 'Imprimir' : 'Reimprimir'}</Button>}
  </article>;
}
