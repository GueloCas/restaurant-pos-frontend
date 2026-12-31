import { createContext, useContext } from 'react';
import type { Ticket } from '../../features/printing/tickets';

/** Comandas recientes: las carga CajaLayout (para el contador del menú) y las usa la pantalla Comandas. */
export interface CajaTickets {
  data: Ticket[] | null;
  error: unknown;
  reload: () => void;
}

export const CajaTicketsContext = createContext<CajaTickets>({ data: null, error: null, reload: () => {} });
export const useCajaTickets = () => useContext(CajaTicketsContext);
