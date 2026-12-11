import { supabase } from '../../lib/supabase';
import { mergeSettings, NOT_UPDATED } from './model';

export interface Tenant { id: string; name: string; settings: unknown }

export async function fetchTenant(tenantId: string, signal: AbortSignal): Promise<Tenant> {
  const { data, error } = await supabase.from('tenants').select('id, name, settings').eq('id', tenantId).abortSignal(signal).single();
  if (error) throw error;
  return data;
}

/**
 * Guarda el nombre y las horas de "pedido olvidado". Lee la configuración justo antes para no pisar otras claves.
 * Para quien no es administrador el update no da error, afecta 0 filas: por eso se exige exactamente una.
 */
export async function saveTenant(tenantId: string, name: string, staleOrderHours: number): Promise<void> {
  const current = await supabase.from('tenants').select('settings').eq('id', tenantId).single();
  if (current.error) throw current.error;
  const { data, error } = await supabase.from('tenants').update({ name: name.trim(), settings: mergeSettings(current.data.settings, staleOrderHours) as never }).eq('id', tenantId).select('id');
  if (error) throw error;
  if (data?.length !== 1) throw new Error(NOT_UPDATED);
}
