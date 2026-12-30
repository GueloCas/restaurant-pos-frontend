// Agrupa ráfagas de señales en una sola llamada. Función pura: el reloj se puede inyectar para probarla.
export interface Clock {
  now: () => number;
  setTimeout: (callback: () => void, ms: number) => unknown;
  clearTimeout: (handle: unknown) => void;
}

export const systemClock: Clock = {
  now: () => Date.now(),
  setTimeout: (callback, ms) => setTimeout(callback, ms),
  clearTimeout: handle => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export interface Coalescer {
  /** Anota una señal: la llamada sale cuando pasan `quietMs` sin otra, o `maxWaitMs` desde la primera de la ráfaga. */
  push: () => void;
  /** Si hay señales pendientes, llama ya. */
  flush: () => void;
  /** Descarta lo pendiente sin llamar. */
  cancel: () => void;
}

export function createCoalescer(fire: () => void, options: { quietMs?: number; maxWaitMs?: number } = {}, clock: Clock = systemClock): Coalescer {
  const quietMs = options.quietMs ?? 300;
  const maxWaitMs = Math.max(options.maxWaitMs ?? 1500, quietMs);
  let handle: unknown = null;
  let started = 0;
  const run = () => { handle = null; fire(); };
  return {
    push() {
      const now = clock.now();
      if (handle === null) started = now;
      else clock.clearTimeout(handle);
      // Una ráfaga que no termina no puede posponer la recarga para siempre.
      handle = clock.setTimeout(run, Math.max(0, Math.min(quietMs, started + maxWaitMs - now)));
    },
    flush() {
      if (handle === null) return;
      clock.clearTimeout(handle);
      run();
    },
    cancel() {
      if (handle !== null) clock.clearTimeout(handle);
      handle = null;
    },
  };
}
