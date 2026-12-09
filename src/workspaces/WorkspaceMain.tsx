import { Suspense } from 'react';
import { Outlet } from 'react-router-dom';
import { LoadingState } from '../components/ui';

export function SkipLink() {
  return <a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:rounded-lg focus:bg-surface focus:p-4">Ir al contenido</a>;
}

export function WorkspaceMain() {
  return <main id="main-content" tabIndex={-1} className="mx-auto w-full min-w-0 max-w-6xl flex-1 p-pad focus:outline-none">
    <Suspense fallback={<LoadingState>Cargando vista…</LoadingState>}><Outlet /></Suspense>
  </main>;
}
