import { createContext } from 'react';

/** Espacio sobre la barra inferior de Salón, donde una pantalla puede dejar una bandeja fija. */
export const SalonDockContext = createContext<HTMLElement | null>(null);
