import { useState } from 'react';
import { PageHeader } from '../../../components/ui';
import { ShiftPanel } from '../../../features/shifts/ShiftPanel';

export function Shift() {
  const [panelKey, setPanelKey] = useState(0);
  return <>
    <PageHeader title="Turno" description="Apertura, movimientos, cierre y cierres anteriores." />
    <ShiftPanel key={panelKey} onChanged={() => setPanelKey(value => value + 1)} />
  </>;
}
