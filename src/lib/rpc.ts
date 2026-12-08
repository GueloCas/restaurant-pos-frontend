import type { Json } from './database.types';

export type JsonObject = { [key: string]: Json | undefined };

// Las RPC que devuelven jsonb llegan tipadas como Json. Esto permite validar su forma
// antes de convertirlas al tipo de dominio.
export function jsonObject(value: Json | null | undefined): JsonObject | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value : null;
}

// Los tipos generados no marcan los argumentos de las RPC como opcionales, aunque la función SQL
// acepte null (por ejemplo, el valor esperado cuando se crea un registro nuevo).
export function nullableArg<T>(value: T | null): T {
  return value as T;
}
