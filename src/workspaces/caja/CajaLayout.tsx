import { useEffect, useState } from 'react';
import { Brand } from '../../components/Brand';
import { NoticeStack } from '../../components/NoticeStack';
import { useAuth } from '../../context/auth-context';
import { useBoardNotices } from '../../features/orders/useBoardNotices';
import { fetchTickets } from '../../features/printing/service';
import { splitTickets } from '../../features/printing/tickets';
import { fetchShifts, type ShiftState } from '../../features/shifts/service';
import { chime } from '../../lib/appChime';
import { useResource } from '../../lib/useResource';
import { navFor } from '../../lib/workspaces';
import { AccountMenu } from '../AccountMenu';
import { ModeBadge } from '../ModeBadge';
import { NavList } from '../NavList';
import { useRememberWorkspace } from '../storage';
import { SkipLink, WorkspaceMain } from '../WorkspaceMain';
import { WorkspaceSwitcher } from '../WorkspaceSwitcher';
import { CajaShiftContext } from './shift';
import { ShiftPass } from './ShiftPass';
import { CajaTicketsContext } from './tickets';

export function CajaLayout() {
  const { profile } = useAuth();
  useRememberWorkspace('caja');
  const { notices, dismiss } = useBoardNotices('caja');
  // Si el sonido está activado, comprueba al abrir Caja que el navegador lo deje sonar (si no, la cola lo avisa).
  useEffect(() => { chime.sync(); }, []);
  const items = profile ? navFor('caja', profile.role) : [];
  const resource = useResource(profile?.tenant_id ?? null, signal => fetchShifts(signal), { refreshMs: 15_000 });
  // Si una recarga falla, la barra y las pantallas conservan el último estado conocido.
  const [known, setKnown] = useState<ShiftState | null>(null);
  if (resource.data && resource.data !== known) setKnown(resource.data);
  const [movements, setMovements] = useState(0);
  const shift = { data: resource.data ?? known, error: resource.error, reload: resource.reload };
  const tickets = useResource(profile?.tenant_id ?? null, (signal, tenantId) => fetchTickets(tenantId, signal), { refreshMs: 15_000, live: true });
  const counts = { '/caja/comandas': splitTickets(tickets.data ?? []).pending.length };
  return <div data-space="caja" className="flex min-h-svh flex-col md:flex-row">
    <SkipLink />
    <aside className="sticky top-0 hidden h-svh w-24 shrink-0 flex-col gap-3 border-r border-border bg-surface px-2 py-3 md:flex print:hidden">
      <div className="flex justify-center"><Brand compact /></div>
      <NavList items={items} variant="compact" counts={counts} />
      <div className="mt-auto flex flex-col gap-2">
        <WorkspaceSwitcher current="caja" position="side" compact />
        <AccountMenu position="side" variant="compact" />
      </div>
    </aside>
    <div className="flex min-w-0 flex-1 flex-col">
      <header className="flex flex-wrap items-center gap-2 border-b border-border bg-surface px-3 py-2 md:hidden print:hidden">
        <Brand compact />
        <WorkspaceSwitcher current="caja" position="down-left" />
        <ModeBadge workspace="caja" />
        <AccountMenu position="down-right" className="ml-auto" />
      </header>
      <CajaShiftContext value={shift}>
        <div data-slot="shift-pass" className="flex min-h-row items-center gap-3 border-b border-border bg-surface px-pad py-2 md:sticky md:top-0 md:z-20 print:hidden">
          <ShiftPass onMovement={() => setMovements(value => value + 1)} />
          <ModeBadge workspace="caja" className="hidden shrink-0 md:inline-flex" />
        </div>
        <CajaTicketsContext value={tickets}>
          <WorkspaceMain context={movements} />
        </CajaTicketsContext>
      </CajaShiftContext>
      <div className="sticky bottom-0 z-20 print:hidden">
        <NoticeStack notices={notices} space="caja" onDismiss={dismiss} />
        <div className="border-t border-border bg-surface md:hidden"><NavList items={items} variant="bottom" counts={counts} /></div>
      </div>
    </div>
  </div>;
}
