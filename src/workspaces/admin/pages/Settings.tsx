import { EmptyState, PageHeader } from '../../../components/ui';

export function Settings() {
  return <>
    <PageHeader title="Configuración" description="Datos del restaurante y destinos de impresión." />
    <EmptyState title="Todavía no está disponible" description="Por ahora, el destino de impresión de cada categoría se cambia desde Carta." />
  </>;
}
