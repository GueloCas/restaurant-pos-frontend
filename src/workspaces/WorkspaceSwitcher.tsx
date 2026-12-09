import { Check, ChevronsUpDown } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/auth-context';
import { workspaceLabels, workspacePath, workspacesFor, type Workspace } from '../lib/workspaces';
import { Dropdown, type DropdownPosition } from './Dropdown';

/** Cambia de espacio sin cerrar sesión. No aparece si el rol tiene un solo espacio. */
export function WorkspaceSwitcher({ current, position, compact = false, className = '' }: { current: Workspace; position: DropdownPosition; compact?: boolean; className?: string }) {
  const { profile } = useAuth();
  const spaces = profile ? workspacesFor(profile.role) : [];
  if (spaces.length < 2) return null;
  return <Dropdown label={`Cambiar de espacio. Estás en ${workspaceLabels[current]}`} position={position} variant="secondary" className={className} triggerClassName={compact ? 'w-full flex-col gap-1 px-1! text-xs!' : 'w-full justify-between'}
    trigger={<><span>{workspaceLabels[current]}</span><ChevronsUpDown aria-hidden="true" className="size-4 shrink-0" /></>}>
    <nav aria-label="Espacios de trabajo">
      <ul className="m-0 list-none p-0">{spaces.map(space => <li key={space}>
        <Link to={workspacePath(space)} aria-current={space === current ? 'page' : undefined} className={`flex min-h-control items-center justify-between gap-3 rounded-lg px-3 hover:bg-primary-soft ${space === current ? 'font-bold' : 'font-medium'}`}>
          {workspaceLabels[space]}{space === current && <Check aria-hidden="true" className="size-4" />}
        </Link>
      </li>)}</ul>
    </nav>
  </Dropdown>;
}
