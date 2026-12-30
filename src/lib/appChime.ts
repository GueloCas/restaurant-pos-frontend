import { createChime, type AudioContextLike } from './chime';

type AudioWindow = Window & typeof globalThis & { webkitAudioContext?: new () => AudioContext };

export const chime = createChime({
  storage: typeof localStorage === 'undefined' ? null : localStorage,
  createContext: () => {
    if (typeof window === 'undefined') return null;
    const Context = window.AudioContext ?? (window as AudioWindow).webkitAudioContext;
    try { return Context ? new Context() as unknown as AudioContextLike : null; } catch { return null; }
  },
  onGesture: callback => {
    const events = ['pointerdown', 'keydown', 'touchstart'] as const;
    const run = () => { stop(); callback(); };
    const stop = () => { for (const name of events) window.removeEventListener(name, run, true); };
    for (const name of events) window.addEventListener(name, run, true);
    return stop;
  },
});
