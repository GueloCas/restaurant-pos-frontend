import { createContext, useContext } from 'react';
import type { ShiftState } from '../../features/shifts/service';

/** Turno compartido de la caja: lo carga CajaLayout y lo usan la barra y las pantallas. */
export interface CajaShift {
  /** Último estado conocido; null mientras no ha respondido nunca. */
  data: ShiftState | null;
  error: unknown;
  reload: () => void;
}

export const CajaShiftContext = createContext<CajaShift>({ data: null, error: null, reload: () => {} });
export const useCajaShift = () => useContext(CajaShiftContext);
