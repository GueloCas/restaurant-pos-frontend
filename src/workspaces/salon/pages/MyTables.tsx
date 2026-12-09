import { PageHeader } from '../../../components/ui';
import { Shortcuts } from '../../Shortcuts';

export function MyTables() {
  return <>
    <PageHeader title="Mis mesas" description="Pronto verás aquí las mesas que atiendes." />
    <Shortcuts items={[
      { path: '/salon/mesas', title: 'Ir al salón', description: 'Abre una mesa o revisa su pedido.' },
      { path: '/salon/carta', title: 'Ver la carta', description: 'Precios y disponibilidad.' },
    ]} />
  </>;
}
