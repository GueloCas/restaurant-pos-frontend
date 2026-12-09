// Último espacio usado, por cuenta. Si el navegador bloquea localStorage, se usa el espacio por defecto.
import { useEffect } from 'react';
import { useAuth } from '../context/auth-context';
import { workspaceStorageKey, type Workspace } from '../lib/workspaces';

export function storedWorkspace(userId: string): string | null {
  try { return localStorage.getItem(workspaceStorageKey(userId)); }
  catch { return null; }
}

export function useRememberWorkspace(workspace: Workspace) {
  const userId = useAuth().user?.id;
  useEffect(() => {
    if (!userId) return;
    try { localStorage.setItem(workspaceStorageKey(userId), workspace); }
    catch { /* Sin almacenamiento: no se recuerda. */ }
  }, [userId, workspace]);
}
