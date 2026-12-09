import { useEffect, useRef } from 'react';
import { Menu, X } from 'lucide-react';
import { Brand } from '../../components/Brand';
import { Button } from '../../components/ui';
import { useAuth } from '../../context/auth-context';
import { navFor, type NavItem } from '../../lib/workspaces';
import { AccountMenu } from '../AccountMenu';
import { NavList } from '../NavList';
import { useRememberWorkspace } from '../storage';
import { SkipLink, WorkspaceMain } from '../WorkspaceMain';
import { WorkspaceSwitcher } from '../WorkspaceSwitcher';

// El cajón es un <dialog>: atrapa el foco, se cierra con Escape y devuelve el foco al botón que lo abrió.
function Drawer({ items }: { items: NavItem[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const close = () => dialog.current?.close();
  useEffect(() => {
    // Si la ventana pasa a escritorio con el cajón abierto, el menú fijo lo reemplaza.
    const desktop = window.matchMedia('(min-width: 64rem)');
    const sync = () => { if (desktop.matches) dialog.current?.close(); };
    desktop.addEventListener('change', sync);
    return () => desktop.removeEventListener('change', sync);
  }, []);
  return <>
    <Button variant="ghost" aria-label="Abrir menú" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()} className="min-w-control px-0!"><Menu aria-hidden="true" className="size-6" /></Button>
    <dialog ref={dialog} aria-label="Menú" onClick={event => { if (event.target === event.currentTarget) close(); }} className="drawer m-0 h-dvh max-h-none w-72 max-w-[85vw] border-r border-border bg-surface p-0 text-foreground shadow-xl backdrop:bg-foreground/40">
      <div className="flex min-h-full flex-col gap-4 p-4">
        <div className="flex items-center justify-between gap-2">
          <Brand />
          <Button variant="ghost" aria-label="Cerrar menú" onClick={close} className="min-w-control px-0!"><X aria-hidden="true" className="size-6" /></Button>
        </div>
        <WorkspaceSwitcher current="admin" position="down-left" />
        <NavList items={items} variant="side" onNavigate={close} />
      </div>
    </dialog>
  </>;
}

export function AdminLayout() {
  const { profile } = useAuth();
  useRememberWorkspace('admin');
  const items = profile ? navFor('admin', profile.role) : [];
  return <div data-space="admin" className="flex min-h-svh flex-col lg:flex-row">
    <SkipLink />
    <aside className="sticky top-0 hidden h-svh w-60 shrink-0 flex-col gap-4 border-r border-border bg-surface p-4 lg:flex print:hidden">
      <Brand />
      <WorkspaceSwitcher current="admin" position="down-left" />
      <div className="min-h-0 flex-1 overflow-y-auto"><NavList items={items} variant="side" /></div>
      <AccountMenu position="up-left" variant="full" />
    </aside>
    <header className="flex items-center gap-2 border-b border-border bg-surface px-3 py-2 lg:hidden print:hidden">
      <Drawer items={items} />
      <Brand />
      <AccountMenu position="down-right" className="ml-auto" />
    </header>
    <div className="flex min-w-0 flex-1 flex-col"><WorkspaceMain /></div>
  </div>;
}
