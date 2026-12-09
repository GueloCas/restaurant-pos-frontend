import { PageHeader } from '../../../components/ui';
import { useAuth } from '../../../context/auth-context';
import { longDate } from '../../../lib/format';
import { Shortcuts } from '../../Shortcuts';

export function Summary() {
  const { profile } = useAuth();
  const name = profile?.full_name.trim();
  return <>
    <PageHeader title="Resumen" description={`${name ? `Hola, ${name}. ` : ''}Hoy es ${longDate.format(new Date())}.`} />
    <Shortcuts items={[
      { path: '/admin/ventas', title: 'Ventas', description: 'Cobros, propinas y devoluciones.' },
      { path: '/admin/salon', title: 'Salón', description: 'Mesas y zonas.' },
      { path: '/admin/carta', title: 'Carta', description: 'Productos, categorías y opciones.' },
      { path: '/admin/equipo', title: 'Equipo', description: 'Empleados y roles.' },
      { path: '/salon', title: 'Trabajar como mesero', description: 'Cambia al espacio Salón.' },
      { path: '/caja', title: 'Trabajar en caja', description: 'Cambia al espacio Caja.' },
    ]} />
  </>;
}
