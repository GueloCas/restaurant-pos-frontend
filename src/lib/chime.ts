// Tono corto de aviso de Caja, hecho con Web Audio (sin archivos de audio). Viene apagado, se activa con un botón y se
// recuerda en este equipo. Los navegadores no dejan sonar hasta que la persona toca la pantalla: mientras tanto el estado
// queda como `blocked` para que la pantalla lo diga. La lógica es una fábrica con dependencias inyectadas (se prueba en
// tests/chime.test.mjs); `chime` es la instancia del navegador está en appChime.ts.

/** Dos notas cortas, la segunda más aguda. `at` y `seconds` en segundos, `hz` en hertz. */
export const chimeNotes = [
  { at: 0, hz: 880, seconds: 0.12 },
  { at: 0.15, hz: 1174.66, seconds: 0.2 },
] as const;
export const chimeVolume = 0.18;
export const chimeStorageKey = 'pos:caja-sound';

interface ParamLike { setValueAtTime: (value: number, time: number) => unknown; linearRampToValueAtTime: (value: number, time: number) => unknown }
interface NodeLike { connect: (target: unknown) => unknown }
export interface AudioContextLike {
  readonly state: string;
  readonly currentTime: number;
  readonly destination: unknown;
  resume: () => Promise<void>;
  createOscillator: () => NodeLike & { type: string; frequency: { value: number }; start: (when: number) => void; stop: (when: number) => void };
  createGain: () => NodeLike & { gain: ParamLike };
}

export interface ChimeState { enabled: boolean; blocked: boolean }

export interface ChimeDeps {
  storage: Pick<Storage, 'getItem' | 'setItem'> | null;
  createContext: () => AudioContextLike | null;
  /** Llama a `callback` en el primer toque de la persona; devuelve cómo dejar de esperarlo. */
  onGesture: (callback: () => void) => () => void;
}

export function createChime(deps: ChimeDeps) {
  const read = () => { try { return deps.storage?.getItem(chimeStorageKey) === 'on'; } catch { return false; } };
  const write = (enabled: boolean) => { try { deps.storage?.setItem(chimeStorageKey, enabled ? 'on' : 'off'); } catch { /* Sin almacenamiento no se recuerda. */ } };
  let state: ChimeState = { enabled: read(), blocked: false };
  let context: AudioContextLike | null = null;
  let stopWaiting: (() => void) | null = null;
  const listeners = new Set<() => void>();
  const set = (next: ChimeState) => { if (next.enabled === state.enabled && next.blocked === state.blocked) return; state = next; for (const listener of [...listeners]) listener(); };

  const audio = () => context ??= deps.createContext();
  const waitForGesture = () => {
    if (stopWaiting) return;
    stopWaiting = deps.onGesture(() => {
      stopWaiting = null;
      void context?.resume().then(() => set({ ...state, blocked: context?.state !== 'running' }), () => undefined);
    });
  };
  /** Deja `blocked` según el estado real del audio. */
  const check = () => {
    const ctx = state.enabled ? audio() : null;
    if (!ctx) { set({ ...state, blocked: false }); return false; }
    if (ctx.state === 'running') { set({ ...state, blocked: false }); return true; }
    set({ ...state, blocked: true });
    void ctx.resume().then(() => set({ ...state, blocked: ctx.state !== 'running' }), () => undefined);
    waitForGesture();
    return false;
  };
  const tone = (ctx: AudioContextLike) => {
    const start = ctx.currentTime;
    for (const note of chimeNotes) {
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = note.hz;
      gain.gain.setValueAtTime(0, start + note.at);
      gain.gain.linearRampToValueAtTime(chimeVolume, start + note.at + 0.01);
      gain.gain.linearRampToValueAtTime(0, start + note.at + note.seconds);
      oscillator.connect(gain);
      gain.connect(ctx.destination);
      oscillator.start(start + note.at);
      oscillator.stop(start + note.at + note.seconds + 0.02);
    }
  };

  return {
    get: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    /** Al abrir Caja: si el sonido está activado, comprueba que el navegador lo deje sonar. */
    sync() { if (state.enabled) check(); },
    /** Desde el botón (un toque de la persona): activa, lo recuerda y suena una vez para probarlo. */
    async enable() {
      write(true);
      set({ enabled: true, blocked: state.blocked });
      const ctx = audio();
      if (!ctx) { set({ enabled: true, blocked: true }); return false; }
      try { await ctx.resume(); } catch { /* Se informa abajo con el estado real. */ }
      if (ctx.state === 'running') { set({ enabled: true, blocked: false }); tone(ctx); return true; }
      set({ enabled: true, blocked: true });
      waitForGesture();
      return false;
    },
    disable() { write(false); stopWaiting?.(); stopWaiting = null; set({ enabled: false, blocked: false }); },
    /** Suena si está activado y el navegador lo permite. Devuelve si sonó. */
    play() {
      if (!state.enabled || !check()) return false;
      tone(context!);
      return true;
    },
  };
}
