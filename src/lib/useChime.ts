import { useSyncExternalStore } from 'react';
import { chime } from './appChime';
import type { ChimeState } from './chime';

export function useChime(): ChimeState {
  return useSyncExternalStore(chime.subscribe, chime.get);
}
