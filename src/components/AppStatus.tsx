import { useRef, useState, useSyncExternalStore } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { Button } from './ui';

/** Las pestañas de un punto de venta pasan el día abiertas: se busca una versión nueva cada hora y al volver a ellas. */
const updateCheckMs = 60 * 60 * 1000;

function subscribeConnection(onChange: () => void) {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
}

function watchForUpdates(registration: ServiceWorkerRegistration) {
  const check = () => { if (navigator.onLine) registration.update().catch(() => {}); };
  setInterval(check, updateCheckMs);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
}

/** Avisos de la app instalable: sin conexión y versión nueva. La página solo se recarga cuando la persona lo pide. */
export function AppStatus() {
  const online = useSyncExternalStore(subscribeConnection, () => navigator.onLine);
  const accepted = useRef(false);
  // Otra pestaña de este equipo ya activó la versión nueva: aquí solo falta recargar.
  const [activated, setActivated] = useState(false);
  const { needRefresh: [needRefresh, setNeedRefresh], updateServiceWorker } = useRegisterSW({
    onRegisteredSW: (_url, registration) => { if (registration) watchForUpdates(registration); },
    onNeedReload: () => {
      if (accepted.current) window.location.reload();
      else { setActivated(true); setNeedRefresh(true); }
    },
  });

  const update = () => {
    accepted.current = true;
    if (activated) window.location.reload();
    else void updateServiceWorker();
  };

  return <div className="print:hidden">
    <div role="status" aria-label="Conexión" className="empty:hidden">
      {!online && <p className="m-0 border-b border-attention bg-warning-soft px-4 py-2 text-center font-semibold text-warning">
        Sin conexión. Lo que ves puede estar desactualizado y no se puede guardar nada.
      </p>}
    </div>
    <div role="status" aria-label="Actualización" className="empty:hidden">
      {needRefresh && <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-border bg-info-soft px-3 py-2 text-info">
        <span className="font-semibold">Hay una versión nueva.</span>
        <Button onClick={update}>Actualizar</Button>
        <Button variant="ghost" onClick={() => setNeedRefresh(false)}>Después</Button>
      </div>}
    </div>
  </div>;
}
