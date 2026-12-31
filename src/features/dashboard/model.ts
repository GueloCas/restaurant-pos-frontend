import { elapsed, money } from '../../lib/format';
import type { Role } from '../../lib/permissions';

/** Fila de open_orders_board(): un pedido abierto. Los conteos son de líneas no anuladas. */
export interface BoardOrder {
  order_id: string;
  table_id: string;
  table_number: string;
  zone: string;
  table_status: string;
  waiter_id: string | null;
  waiter_name: string | null;
  created_at: string;
  subtotal: number;
  total_amount: number;
  items_pending: number;
  items_sent: number;
  items_served: number;
  /** Cuándo se agregó la línea pendiente más antigua; null si no hay pendientes. */
  oldest_pending_at: string | null;
  bill_requested: boolean;
  /** Cuándo se pidió la cuenta; null sin cuenta pedida o si no quedó registro de la hora. */
  bill_requested_at: string | null;
}

/** Fila de staff_directory(). Sin correos. */
export interface StaffMember { id: string; full_name: string; role: Role; is_active: boolean }

export interface SalesSummary {
  /** Cobrado vigente, propina incluida. */
  collected: number;
  /** Todos los cobros del día, devueltos incluidos (igual que en Ventas). */
  count: number;
  completed_count: number;
  /** collected / completed_count; null sin cobros vigentes. */
  average_ticket: number | null;
  tips: number;
  refunded: number;
}
export interface FloorSummary {
  tables: number;
  /** Mesas no disponibles, incluidas las que pidieron la cuenta. */
  occupied: number;
  bill_requested: number;
  open_orders: number;
}
export interface ShiftSummary { id: string; opened_by_name: string; opened_at: string; opening_cash: number; expected_cash: number }
/** hour: 0 a 23, hora de Chile. Solo vienen las horas con cobros. */
export interface HourSales { hour: number; amount: number; count: number }
export interface TopProduct { product_id: string; name: string; quantity: number; amount: number }

export type AlertType = 'STALE_ORDER' | 'EMPTY_ORDER' | 'TABLE_MISMATCH' | 'UNAVAILABLE_PRODUCTS' | 'SHIFT_DIFFERENCE' | 'CANCELLATIONS_TODAY';
export type AlertSeverity = 'critical' | 'warning' | 'info';
export type AlertMessageKey =
  | 'stale_order' | 'empty_order' | 'order_on_free_table' | 'table_without_order'
  | 'unavailable_products' | 'shift_shortage' | 'shift_surplus' | 'cancellations_today';
export interface DashboardAlert {
  type: AlertType;
  severity: AlertSeverity;
  message_key: AlertMessageKey;
  /** Pedido (STALE_ORDER, EMPTY_ORDER), mesa (TABLE_MISMATCH) o turno (SHIFT_DIFFERENCE). */
  entity_id: string | null;
  params: { table_id?: string; table_number?: string; since?: string; hours?: number; count?: number; difference?: number; closed_at?: string };
}

export interface DaySummary {
  day: string;
  sales: SalesSummary;
  floor: FloorSummary;
  shift: ShiftSummary | null;
  by_hour: HourSales[];
  top_products: TopProduct[];
  /** Ya vienen ordenadas por prioridad. */
  alerts: DashboardAlert[];
}

export interface ActivitySummary {
  table_number?: string;
  zone?: string;
  previous_number?: string;
  previous_zone?: string;
  status?: string;
  previous_status?: string;
  total?: number;
  product_name?: string;
  custom?: boolean;
  quantity?: number;
  previous_quantity?: number;
  cancelled?: boolean;
  reason?: string;
  amount?: number;
  method?: string;
  kind?: string;
  opening_cash?: number;
  counted_cash?: number;
  difference?: number;
}
/** Fila de recent_activity(). */
export interface ActivityEvent {
  id: string;
  created_at: string;
  actor_id: string | null;
  actor_name: string | null;
  entity: string;
  operation: string;
  entity_id: string;
  summary: ActivitySummary;
}

/** tenants.settings. Solo el administrador del restaurante puede cambiarlo. */
export interface TenantSettings { stale_order_hours?: number }
export const defaultStaleOrderHours = 4;
export function validStaleOrderHours(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 168;
}
export function staleOrderHours(settings: unknown): number {
  const value = typeof settings === 'object' && settings !== null ? (settings as Record<string, unknown>).stale_order_hours : undefined;
  return validStaleOrderHours(value) ? value : defaultStaleOrderHours;
}

const tableName = (number: string | undefined) => number ? `la mesa ${number}` : 'una mesa';

export function alertText(alert: DashboardAlert, now: Date = new Date()): string {
  const { table_number: number, since, count = 0, difference = 0 } = alert.params;
  const table = number ? `La mesa ${number}` : 'Una mesa';
  const age = since ? ` ${elapsed(since, now)}` : '';
  switch (alert.message_key) {
    case 'stale_order': return `${table} tiene un pedido abierto${age}.`;
    case 'empty_order': return `${table} tiene un pedido sin productos, abierto${age}.`;
    case 'order_on_free_table': return `${table} aparece disponible, pero tiene un pedido abierto.`;
    case 'table_without_order': return `${table} aparece ocupada, pero no tiene un pedido abierto.`;
    case 'unavailable_products': return count === 1 ? 'Hay 1 producto marcado como no disponible.' : `Hay ${count} productos marcados como no disponibles.`;
    case 'shift_shortage': return `El último cierre de caja tuvo un faltante de ${money.format(Math.abs(difference))}.`;
    case 'shift_surplus': return `El último cierre de caja tuvo un sobrante de ${money.format(Math.abs(difference))}.`;
    case 'cancellations_today': return count === 1 ? 'Hoy se anuló 1 pedido.' : `Hoy se anularon ${count} pedidos.`;
    default: return 'Hay una alerta que requiere revisión.';
  }
}

const paidWith: Record<string, string> = { CASH: ' en efectivo', DEBIT: ' con débito', CREDIT: ' con crédito', TRANSFER: ' por transferencia' };
const amountText = (value: number | undefined) => money.format(value ?? 0);
const reasonText = (reason: string | undefined) => reason ? ` (motivo: ${reason})` : '';

function activityAction({ entity, operation, summary }: ActivityEvent): string {
  const table = tableName(summary.table_number);
  const line = `${summary.quantity ?? 1} × ${summary.product_name ?? 'producto'}`;
  switch (entity) {
    case 'orders':
      if (operation === 'INSERT') return `abrió un pedido en ${table}`;
      if (operation === 'DELETE') return `eliminó un pedido de ${table}`;
      if (summary.status === summary.previous_status) return `reasignó el pedido de ${table}`;
      if (summary.status === 'CLOSED') return `cerró el pedido de ${table}`;
      if (summary.status === 'CANCELLED') return `anuló el pedido de ${table}${reasonText(summary.reason)}`;
      break;
    case 'order_items':
      // La parte anulada de una línea dividida llega como una línea nueva ya anulada.
      if (operation === 'INSERT' && summary.cancelled) return `anuló ${line} de ${table}${reasonText(summary.reason)}`;
      if (operation === 'INSERT' && summary.custom) return `agregó el cargo ${line} en ${table}`;
      // Al servir parte de una línea, lo servido llega como una línea nueva.
      if (operation === 'INSERT' && summary.status === 'SERVED') return `marcó como servido ${line} de ${table}`;
      if (operation === 'INSERT') return `agregó ${line} en ${table}`;
      if (operation === 'DELETE') return `quitó ${line} de ${table}`;
      if (summary.cancelled) return `anuló ${line} de ${table}${reasonText(summary.reason)}`;
      if (summary.status !== summary.previous_status) {
        if (summary.status === 'SENT') return `envió ${line} de ${table}`;
        if (summary.status === 'SERVED') return `marcó como servido ${line} de ${table}`;
      }
      if (summary.quantity !== summary.previous_quantity) return `cambió la cantidad de ${summary.product_name ?? 'un producto'} de ${summary.previous_quantity} a ${summary.quantity} en ${table}`;
      break;
    case 'payments':
      if (operation === 'INSERT') return `cobró ${amountText(summary.amount)}${paidWith[summary.method ?? ''] ?? ''} en ${table}`;
      break;
    case 'payment_refunds':
      return `devolvió ${amountText(summary.amount)} de ${table}${reasonText(summary.reason)}`;
    case 'cash_shifts':
      if (operation === 'INSERT') return `abrió la caja con un fondo de ${amountText(summary.opening_cash)}`;
      if (summary.status === 'CLOSED') {
        if (!summary.difference) return 'cerró la caja sin diferencias';
        return `cerró la caja con un ${summary.difference < 0 ? 'faltante' : 'sobrante'} de ${amountText(Math.abs(summary.difference))}`;
      }
      break;
    case 'cash_movements':
      return `registró un ${summary.kind === 'OUT' ? 'retiro' : 'ingreso'} de ${amountText(summary.amount)}${reasonText(summary.reason)}`;
    case 'dining_tables':
      if (operation === 'INSERT') return `creó ${table}`;
      if (summary.previous_number !== summary.table_number || summary.previous_zone !== summary.zone) return `editó ${table}`;
      if (summary.status === 'BILL_REQUESTED') return `pidió la cuenta de ${table}`;
      break;
  }
  return 'registró un cambio';
}

/** Frase completa: "Mateo abrió un pedido en la mesa 4". La hora la muestra la pantalla con created_at. */
export function activityText(event: ActivityEvent): string {
  return `${event.actor_name ?? 'Sistema'} ${activityAction(event)}`;
}

export function dashboardError(error: unknown): string {
  const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : null;
  if (code === '42501') return 'Tu cuenta no tiene acceso a esta información.';
  return 'No pudimos cargar la información. Comprueba tu conexión y vuelve a intentarlo.';
}

/** Barra del gráfico de ventas por hora. */
export interface HourBar { hour: number; amount: number; count: number }
const defaultFirstHour = 9;
const defaultLastHour = 22;

/**
 * La base entrega solo las horas con cobros. El gráfico necesita todas las horas del tramo, sin saltos:
 * desde las 9 (o la primera hora con cobros, si es antes) hasta las 22 (o la última, si es después).
 */
export function hourBars(rows: HourSales[]): HourBar[] {
  const valid = rows.filter(row => Number.isInteger(row.hour) && row.hour >= 0 && row.hour <= 23);
  const first = Math.min(defaultFirstHour, ...valid.map(row => row.hour));
  const last = Math.max(defaultLastHour, ...valid.map(row => row.hour));
  const byHour = new Map(valid.map(row => [row.hour, row]));
  return Array.from({ length: last - first + 1 }, (_, index) => {
    const hour = first + index;
    const row = byHour.get(hour);
    return { hour, amount: row?.amount ?? 0, count: row?.count ?? 0 };
  });
}

export const hourLabel = (hour: number) => `${String(hour).padStart(2, '0')}:00`;

/** Un pedido vacío y antiguo llega como EMPTY_ORDER y STALE_ORDER: se muestra una sola vez, con la más específica. */
export function visibleAlerts(alerts: DashboardAlert[]): DashboardAlert[] {
  const empty = new Set(alerts.filter(alert => alert.type === 'EMPTY_ORDER' && alert.entity_id).map(alert => alert.entity_id));
  return alerts.filter(alert => !(alert.type === 'STALE_ORDER' && alert.entity_id && empty.has(alert.entity_id)));
}

export interface AlertAction { label: string; to: string }

/** Acción directa de una alerta. Los pedidos y las mesas se abren en Salón, donde se opera. */
export function alertAction(alert: DashboardAlert): AlertAction | null {
  const tableId = alert.params.table_id;
  switch (alert.type) {
    case 'STALE_ORDER':
    case 'EMPTY_ORDER': return tableId ? { label: 'Ver pedido', to: `/salon/mesas/${tableId}` } : null;
    case 'TABLE_MISMATCH': return tableId ? { label: 'Revisar mesa', to: `/salon/mesas/${tableId}` } : null;
    case 'UNAVAILABLE_PRODUCTS': return { label: 'Ver carta', to: '/admin/carta' };
    case 'SHIFT_DIFFERENCE': return { label: 'Ver cierre', to: '/admin/ventas?tab=cierres' };
    case 'CANCELLATIONS_TODAY': return { label: 'Ver anulaciones', to: '/admin/ventas?tab=anulaciones' };
    default: return null;
  }
}

export const alertTone = { critical: 'danger', warning: 'warning', info: 'info' } as const;
export const alertSeverityLabel = { critical: 'Urgente', warning: 'Atención', info: 'Aviso' } as const;
