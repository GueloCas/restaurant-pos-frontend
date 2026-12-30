import { useState } from 'react';
import { Brand } from '../../components/Brand';
import { NoticeStack } from '../../components/NoticeStack';
import { useAuth } from '../../context/auth-context';
import { useBoardNotices } from '../../features/orders/useBoardNotices';
import { navFor } from '../../lib/workspaces';
import { AccountMenu } from '../AccountMenu';
import { ModeBadge } from '../ModeBadge';
import { NavList } from '../NavList';
import { useRememberWorkspace } from '../storage';
import { SkipLink, WorkspaceMain } from '../WorkspaceMain';
import { WorkspaceSwitcher } from '../WorkspaceSwitcher';
import { SalonDockContext } from './dock';

export function SalonLayout() {
  const { profile } = useAuth();
  useRememberWorkspace('salon');
  const { notices, dismiss } = useBoardNotices('salon');
  const [dock, setDock] = useState<HTMLElement | null>(null);
  return <div data-space="salon" className="flex min-h-svh flex-col">
    <SkipLink />
    <header className="flex flex-wrap items-center gap-2 border-b border-border bg-surface px-3 py-2 print:hidden">
      <Brand compact />
      <WorkspaceSwitcher current="salon" position="down-left" />
      <ModeBadge workspace="salon" />
      <AccountMenu position="down-right" className="ml-auto" />
    </header>
    <SalonDockContext.Provider value={dock}><WorkspaceMain /></SalonDockContext.Provider>
    <div className="sticky bottom-0 z-20 border-t border-border bg-surface print:hidden">
      <NoticeStack notices={notices} space="salon" onDismiss={dismiss} />
      <div ref={setDock} />
      <div className="mx-auto max-w-lg"><NavList items={profile ? navFor('salon', profile.role) : []} variant="bottom" /></div>
    </div>
  </div>;
}
