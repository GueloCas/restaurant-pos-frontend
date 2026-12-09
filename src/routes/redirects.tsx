// Se usan dentro de ProtectedRoute, que ya garantiza sesión y perfil.
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/auth-context';
import { legacyPath, resolveHome } from '../lib/workspaces';
import { storedWorkspace } from '../workspaces/storage';

export function HomeRedirect() {
  const { profile } = useAuth();
  if (!profile) return null;
  return <Navigate to={resolveHome(profile.role, storedWorkspace(profile.id))} replace />;
}

export function LegacyRedirect() {
  const { profile } = useAuth();
  const { pathname, search, hash } = useLocation();
  if (!profile) return null;
  const target = legacyPath(pathname, profile.role) ?? '/inicio';
  return <Navigate to={target.includes('?') ? target : `${target}${search}${hash}`} replace />;
}
