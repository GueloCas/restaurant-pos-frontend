// Bus de señales en vivo. Lo alimenta `RealtimeProvider` (un canal por sesión) y lo escuchan los `useResource`.
// Una señal nunca trae datos: solo avisa que hay que volver a pedir la consulta de siempre.
//  - 'change': algo cambió en las tablas del restaurante (ya agrupado en una sola señal por ráfaga).
//  - 'resync': hay que volver a leer de inmediato (se reconectó el canal, volvió la conexión o la pestaña).
export type LiveSignal = 'change' | 'resync';
type Listener = (signal: LiveSignal) => void;

const listeners = new Set<Listener>();

export function subscribeLive(listener: Listener): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function emitLive(signal: LiveSignal) {
  for (const listener of [...listeners]) listener(signal);
}
