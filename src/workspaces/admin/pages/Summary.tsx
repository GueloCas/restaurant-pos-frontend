import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Button, buttonClass, Card, EmptyState, ErrorState, Field, figureClass, fieldClass, labelClass, LoadingState, Notice, PageHeader, StatTile } from '../../../components/ui';
import { useAuth } from '../../../context/auth-context';
import { activityText, alertAction, alertSeverityLabel, alertText, alertTone, dashboardError, visibleAlerts, type ActivityEvent, type DashboardAlert } from '../../../features/dashboard/model';
import { fetchDaySummary, fetchRecentActivity } from '../../../features/dashboard/service';
import { chileToday } from '../../../features/sales/model';
import { dateTime, longDate, money, time } from '../../../lib/format';
import { useResource } from '../../../lib/useResource';
import { HourChart } from '../HourChart';

const dayText = (day: string) => longDate.format(new Date(`${day}T12:00:00-03:00`));
const refreshMs = 60_000;

/** Resumen del día: ventas del día elegido y, aparte, cómo está el local ahora. */
export function Summary() {
  const { profile } = useAuth();
  const tenantId = profile?.tenant_id ?? null;
  const today = chileToday();
  const [picked, setPicked] = useState<string | null>(null);
  const day = picked ?? today;
  const past = day !== today;
  const summary = useResource(tenantId && `${tenantId}|${picked ?? ''}`, signal => fetchDaySummary(picked, signal), { refreshMs, live: true });
  const activity = useResource(tenantId, signal => fetchRecentActivity(15, signal), { refreshMs, live: true });
  const name = profile?.full_name.trim();
  const data = summary.data;
  const header = <PageHeader title="Resumen" description={`${name ? `Hola, ${name}. ` : ''}${past ? `Ventas del ${dayText(day)}.` : `Hoy es ${longDate.format(new Date())}.`}`}
    actions={<div className="flex flex-wrap items-end gap-2">
      <Field label="Día de las ventas"><input type="date" value={day} max={today} onChange={event => { const value = event.target.value; if (value) setPicked(value >= today ? null : value); }} className={`${fieldClass} w-48 tabular-nums`} /></Field>
      {past && <Button onClick={() => setPicked(null)}>Volver a hoy</Button>}
    </div>} />;

  if (!data) return <>{header}{summary.error ? <ErrorState message={dashboardError(summary.error)} onRetry={summary.reload} /> : <LoadingState>Cargando el resumen…</LoadingState>}</>;
  const { sales, floor, shift } = data;
  const alerts = visibleAlerts(data.alerts);

  return <>
    {header}
    <div className="flex flex-col gap-stack">
      {past && <Notice tone="info">Solo las ventas, las horas y los más vendidos son del {dayText(data.day)}. Las mesas, el turno y las alertas siempre muestran el momento actual.</Notice>}

      <section aria-labelledby="alerts-title">
        <h2 id="alerts-title" className={`m-0 mb-2 ${labelClass}`}>Alertas de ahora{alerts.length ? ` · ${alerts.length}` : ''}</h2>
        {alerts.length ? <ul className="m-0 flex list-none flex-col gap-2 p-0">{alerts.map(alert => <AlertRow key={`${alert.type}-${alert.entity_id ?? alert.message_key}`} alert={alert} />)}</ul>
          : <p role="status" className="m-0 rounded-2xl border border-border bg-surface p-pad text-muted">Todo en orden: no hay pedidos olvidados, diferencias de caja ni mesas con estados raros.</p>}
      </section>

      <section aria-labelledby="sales-title">
        <h2 id="sales-title" className={`m-0 mb-2 ${labelClass}`}>Ventas · {past ? dayText(day) : 'hoy'}</h2>
        <div className="grid grid-cols-2 gap-stack lg:grid-cols-5">
          <StatTile label="Cobrado" value={money.format(sales.collected)} hint="Con propinas" />
          <StatTile label="Cobros" value={sales.completed_count} hint={sales.count > sales.completed_count ? `${sales.count - sales.completed_count} ${sales.count - sales.completed_count === 1 ? 'devuelto' : 'devueltos'}` : undefined} />
          <StatTile label="Ticket promedio" value={sales.average_ticket === null ? '—' : money.format(sales.average_ticket)} />
          <StatTile label="Propinas" value={money.format(sales.tips)} />
          <StatTile label="Devuelto" value={money.format(sales.refunded)} />
        </div>
      </section>

      <section aria-labelledby="now-title">
        <h2 id="now-title" className={`m-0 mb-2 ${labelClass}`}>El local, ahora</h2>
        <div className="grid grid-cols-2 gap-stack lg:grid-cols-3">
          <StatTile label="Mesas ocupadas" value={`${floor.occupied} de ${floor.tables}`} hint={floor.bill_requested ? `${floor.bill_requested} ${floor.bill_requested === 1 ? 'pidió' : 'pidieron'} la cuenta` : `${floor.open_orders} ${floor.open_orders === 1 ? 'pedido abierto' : 'pedidos abiertos'}`} />
          <StatTile label="Turno de caja" value={shift ? 'Abierto' : 'Cerrado'} hint={shift ? `Desde las ${time.format(new Date(shift.opened_at))} · ${shift.opened_by_name}` : 'Nadie ha abierto la caja'} />
          <StatTile label="Efectivo esperado" value={shift ? money.format(shift.expected_cash) : '—'} hint={shift ? `Fondo inicial ${money.format(shift.opening_cash)}` : undefined} />
        </div>
      </section>

      <div className="grid gap-stack lg:grid-cols-[3fr_2fr]">
        <Card aria-labelledby="hours-title">
          <h2 id="hours-title" className="m-0 mb-3 text-lg">Ventas por hora</h2>
          <HourChart rows={data.by_hour} />
        </Card>
        <Card aria-labelledby="top-title">
          <h2 id="top-title" className="m-0 mb-3 text-lg">Más vendidos</h2>
          {data.top_products.length ? <ol className="m-0 flex list-none flex-col p-0">{data.top_products.map((product, index) => <li key={product.product_id} className="flex min-h-row items-center gap-3 border-b border-border-soft py-2 last:border-b-0">
            <span className={`${figureClass} w-6 text-lg text-muted`}>{index + 1}</span>
            <span className="min-w-0 flex-1 break-words font-semibold">{product.name}</span>
            <span className="text-right"><span className={`${figureClass} block text-lg`}>{product.quantity} u.</span><span className="block text-sm text-muted">{money.format(product.amount)}</span></span>
          </li>)}</ol> : <p className="m-0 text-sm text-muted">Todavía no hay productos cobrados este día.</p>}
        </Card>
      </div>

      <Card aria-labelledby="activity-title">
        <h2 id="activity-title" className="m-0 mb-3 text-lg">Actividad reciente</h2>
        {activity.error && !activity.data ? <ErrorState title="No pudimos cargar la actividad" message="Revisa tu conexión e inténtalo de nuevo." onRetry={activity.reload} />
          : !activity.data ? <p role="status" className="m-0 text-sm text-muted">Cargando actividad…</p>
            : !activity.data.length ? <EmptyState title="Todavía no hay actividad" />
              : <ul className="m-0 flex list-none flex-col p-0">{activity.data.map(event => <ActivityRow key={event.id} event={event} />)}</ul>}
      </Card>

      <section aria-label="Cambiar de espacio" className="flex flex-wrap gap-3">
        <Link to="/salon" className={buttonClass('secondary')}>Trabajar como mesero</Link>
        <Link to="/caja" className={buttonClass('secondary')}>Trabajar en caja</Link>
      </section>
    </div>
  </>;
}

function AlertRow({ alert }: { alert: DashboardAlert }) {
  const action = alertAction(alert);
  return <li className="flex min-h-row flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-border bg-surface px-pad py-2">
    <Badge tone={alertTone[alert.severity]}>{alertSeverityLabel[alert.severity]}</Badge>
    <p className="m-0 min-w-0 flex-1 basis-60">{alertText(alert)}</p>
    {action && <Link to={action.to} className={buttonClass('secondary')}>{action.label}</Link>}
  </li>;
}

function ActivityRow({ event }: { event: ActivityEvent }) {
  const at = new Date(event.created_at);
  return <li className="flex flex-wrap items-baseline gap-x-3 border-b border-border-soft py-2 last:border-b-0">
    <time dateTime={event.created_at} title={dateTime.format(at)} className={`${figureClass} w-20 shrink-0 text-muted`}>{time.format(at)}</time>
    <span className="min-w-0 flex-1 break-words">{activityText(event)}</span>
  </li>;
}
