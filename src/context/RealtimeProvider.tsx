import { useEffect, type ReactNode } from 'react';
import { createCoalescer } from '../lib/coalesce';
import { emitLive } from '../lib/live';
import { supabase } from '../lib/supabase';
import { useAuth } from './auth-context';

/** Tablas cuyo cambio mueve los tableros. Lo que llega por ellas es solo una señal para volver a leer. */
const tables = ['orders', 'order_items', 'dining_tables', 'print_jobs'] as const;
let channelCount = 0;

/**
 * Un canal de Realtime por sesión, compartido por todas las pantallas (a través de `lib/live.ts`) y cerrado al salir.
 * - Filtra por restaurante en el servidor. Un filtro además deja fuera los DELETE (Realtime no los filtra ni les aplica
 *   RLS; llegarían con la clave primaria a cualquier restaurante): ver docs/plan-rediseno-por-rol.md (Fase 7B › "Qué recibe cada rol").
 * - Los eventos seguidos se agrupan en una sola señal 'change'.
 * - Al reconectar, al volver la red o al volver a la pestaña se emite 'resync' para leer de inmediato.
 * - El sondeo de `useResource` sigue como respaldo si el canal no conecta.
 */
export function RealtimeProvider({ children }: { children: ReactNode }) {
  const { session, profile } = useAuth();
  const userId = session?.user.id;
  const tenantId = profile?.tenant_id;
  const active = Boolean(userId && tenantId);

  useEffect(() => {
    if (!active || !tenantId) return;
    const burst = createCoalescer(() => emitLive('change'));
    const channel = supabase.channel(`pos:${tenantId}:${++channelCount}`);
    for (const table of tables) {
      channel.on('postgres_changes', { event: '*', schema: 'public', table, filter: `tenant_id=eq.${tenantId}` }, () => burst.push());
    }
    let wasDown = false;
    channel.subscribe(status => {
      if (status === 'SUBSCRIBED') {
        // La primera conexión no necesita releer (las pantallas acaban de cargar); las siguientes sí: pudo pasar de todo mientras no había canal.
        if (wasDown) emitLive('resync');
        wasDown = false;
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        wasDown = true;
      }
    });
    const resync = () => { if (document.visibilityState === 'visible') emitLive('resync'); };
    document.addEventListener('visibilitychange', resync);
    window.addEventListener('online', resync);
    return () => {
      document.removeEventListener('visibilitychange', resync);
      window.removeEventListener('online', resync);
      burst.cancel();
      void supabase.removeChannel(channel);
    };
  }, [active, tenantId, userId]);

  return children;
}
