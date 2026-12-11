import { useState, type ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/auth-context';
import { canUseWorkspace, defaultWorkspace, workspacePath, type Workspace } from '../lib/workspaces';
import { PublicPanel, PublicShell } from './PublicShell';
import { Button, Notice } from './ui';

export function ProtectedRoute({ children, workspace }: { children: ReactNode; workspace?: Workspace }) {
  const { session, profile, loading, authError, retryAuth, signOut } = useAuth();
  const [leaving, setLeaving] = useState(false);
  const [exitError, setExitError] = useState('');
  const leave = async () => {
    setLeaving(true);
    setExitError('');
    try { await signOut(); }
    catch { setExitError('No pudimos cerrar tu sesión. Vuelve a intentarlo.'); }
    finally { setLeaving(false); }
  };
  if (loading) return <PublicShell><PublicPanel label="Acceso"><p role="status" className="m-0 text-muted">Verificando tu acceso…</p></PublicPanel></PublicShell>;
  if (!session && !authError) return <Navigate to="/login" replace />;
  if (authError || !profile) return (
    <PublicShell>
      <PublicPanel label="Acceso">
        <h1 className="m-0 text-title">No pudimos verificar tu acceso</h1>
        <p role="alert" className="mb-0 mt-3 text-muted">{authError || 'Tu cuenta necesita un perfil asociado a un restaurante. Contacta al administrador.'}</p>
        {exitError && <Notice tone="danger" className="mt-4">{exitError}</Notice>}
        <div className="mt-6 flex flex-wrap gap-3">
          <Button variant="primary" disabled={leaving} onClick={retryAuth}>Reintentar</Button>
          {session && <Button disabled={leaving} onClick={leave}>{leaving ? 'Cerrando sesión…' : 'Cerrar sesión'}</Button>}
        </div>
      </PublicPanel>
    </PublicShell>
  );
  // Un espacio no permitido lleva al inicio del espacio por defecto, sin pantalla de "sin acceso".
  if (workspace && !canUseWorkspace(profile.role, workspace)) return <Navigate to={workspacePath(defaultWorkspace(profile.role))} replace />;
  return children;
}
