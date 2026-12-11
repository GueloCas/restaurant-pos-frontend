import { useId, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ErrorState, LoadingState, PageHeader, Tabs, tabPanelProps } from '../../../components/ui';
import { Cancellations } from '../../../features/sales/Cancellations';
import { chileToday } from '../../../features/sales/model';
import { Refunds } from '../../../features/sales/Refunds';
import { RangeForm, type DayRange } from '../../../features/sales/RangeForm';
import { SalesPage } from '../../../features/sales/SalesPage';
import { fetchShifts } from '../../../features/shifts/service';
import { ShiftHistory } from '../../../features/shifts/ShiftHistory';
import { useResource } from '../../../lib/useResource';
import { useAuth } from '../../../context/auth-context';

type Tab = 'cobros' | 'cierres' | 'anulaciones' | 'devoluciones';
const tabs = [{ value: 'cobros', label: 'Cobros' }, { value: 'cierres', label: 'Cierres de caja' }, { value: 'anulaciones', label: 'Anulaciones' }, { value: 'devoluciones', label: 'Devoluciones' }] as const;
const isTab = (value: string | null): value is Tab => tabs.some(tab => tab.value === value);

/** Ventas e informes. El rango de fechas se comparte entre Cobros, Anulaciones y Devoluciones. */
export function Sales() {
  const [params, setParams] = useSearchParams();
  const id = useId();
  const requested = params.get('tab');
  const tab: Tab = isTab(requested) ? requested : 'cobros';
  const [range, setRange] = useState<DayRange>(() => ({ from: chileToday(), to: chileToday() }));
  const choose = (value: Tab) => setParams(value === 'cobros' ? {} : { tab: value }, { replace: true });
  const reportKey = `${range.from}|${range.to}`;
  return <>
    <PageHeader title="Ventas" description="Cobros, cierres de caja, anulaciones y devoluciones." />
    <Tabs id={id} label="Informes" items={[...tabs]} value={tab} onChange={choose} />
    <div {...tabPanelProps(id, tab)} className="flex flex-col gap-stack focus:outline-none">
      {tab !== 'cierres' && <RangeForm range={range} onApply={setRange} />}
      {tab === 'cobros' && <SalesPage key={reportKey} range={range} />}
      {tab === 'cierres' && <Closings />}
      {tab === 'anulaciones' && <Cancellations key={reportKey} range={range} />}
      {tab === 'devoluciones' && <Refunds key={reportKey} range={range} />}
    </div>
  </>;
}

function Closings() {
  const { profile } = useAuth();
  const shifts = useResource(profile?.tenant_id ?? null, signal => fetchShifts(signal));
  if (shifts.error) return <ErrorState message="No pudimos cargar los cierres de caja. Revisa tu conexión." onRetry={shifts.reload} />;
  if (!shifts.data) return <LoadingState>Cargando cierres…</LoadingState>;
  return <ShiftHistory history={shifts.data.history} />;
}
