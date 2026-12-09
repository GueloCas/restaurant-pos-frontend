import { Link } from 'react-router-dom';
import { Brand } from '../../components/Brand';
import { labelClass } from '../../components/ui';
import { useAuth } from '../../context/auth-context';
import { navFor } from '../../lib/workspaces';
import { AccountMenu } from '../AccountMenu';
import { ModeBadge } from '../ModeBadge';
import { NavList } from '../NavList';
import { useRememberWorkspace } from '../storage';
import { SkipLink, WorkspaceMain } from '../WorkspaceMain';
import { WorkspaceSwitcher } from '../WorkspaceSwitcher';

export function CajaLayout() {
  const { profile } = useAuth();
  useRememberWorkspace('caja');
  const items = profile ? navFor('caja', profile.role) : [];
  return <div data-space="caja" className="flex min-h-svh flex-col md:flex-row">
    <SkipLink />
    <aside className="sticky top-0 hidden h-svh w-24 shrink-0 flex-col gap-3 border-r border-border bg-surface px-2 py-3 md:flex print:hidden">
      <div className="flex justify-center"><Brand compact /></div>
      <NavList items={items} variant="compact" />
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
      {/* Espacio reservado para el pase del turno: la fase 4 lo llena con apertura, efectivo y acciones. */}
      <div data-slot="shift-pass" className="flex min-h-row items-center justify-between gap-3 border-b border-border bg-surface px-pad py-2 print:hidden">
        <div>
          <p className={`m-0 ${labelClass}`}>Turno</p>
          <Link to="/caja/turno" className="inline-flex min-h-control items-center font-semibold underline">Ver estado del turno</Link>
        </div>
        <ModeBadge workspace="caja" className="hidden md:inline-flex" />
      </div>
      <WorkspaceMain />
      <div className="sticky bottom-0 z-20 border-t border-border bg-surface md:hidden print:hidden"><NavList items={items} variant="bottom" /></div>
    </div>
  </div>;
}
