import { supabase } from '../../lib/supabase';
import type { StaffMember } from '../dashboard/model';

/** Compañeros del restaurante (todos los roles), ordenados por nombre. Incluye a los inactivos. */
export async function fetchStaffDirectory(signal: AbortSignal): Promise<StaffMember[]> {
  const { data, error } = await supabase.rpc('staff_directory').abortSignal(signal);
  if (error) throw error;
  return (data ?? []) as StaffMember[];
}
