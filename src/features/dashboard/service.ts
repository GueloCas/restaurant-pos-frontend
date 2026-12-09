import { supabase } from '../../lib/supabase';
import { jsonObject } from '../../lib/rpc';
import type { ActivityEvent, DaySummary } from './model';

/** Resumen del día (solo administración). day en formato AAAA-MM-DD; sin día, hoy en Chile. */
export async function fetchDaySummary(day: string | null, signal: AbortSignal): Promise<DaySummary> {
  const { data, error } = await supabase.rpc('admin_day_summary', day ? { p_day: day } : {}).abortSignal(signal);
  if (error) throw error;
  const summary = jsonObject(data);
  if (!summary || !jsonObject(summary.sales) || !jsonObject(summary.floor) || !Array.isArray(summary.by_hour) || !Array.isArray(summary.top_products) || !Array.isArray(summary.alerts)) throw new Error('Invalid summary response');
  return summary as unknown as DaySummary;
}

/** Actividad reciente (administración y caja), de la más nueva a la más antigua. Máximo 100. */
export async function fetchRecentActivity(limit: number, signal: AbortSignal): Promise<ActivityEvent[]> {
  const { data, error } = await supabase.rpc('recent_activity', { p_limit: limit }).abortSignal(signal);
  if (error) throw error;
  return (data ?? []).map(row => ({ ...row, summary: jsonObject(row.summary) ?? {} })) as ActivityEvent[];
}
