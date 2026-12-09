import { Link, useSearchParams } from 'react-router-dom';
import { buttonClass, EmptyState, ErrorState, LoadingState, PageHeader } from '../../../components/ui';
import { useAuth } from '../../../context/auth-context';
import { fetchCatalog } from '../../../features/catalog/service';
import { ModifiersPage } from '../../../features/modifiers/ModifiersPage';
import { MenuPicker } from '../../../features/orders/components/MenuPicker';
import { useResource } from '../../../lib/useResource';

/** Carta de Salón, solo de consulta. Con ?tab=opciones, acompañamientos y extras. */
export function Menu() {
  const [params] = useSearchParams();
  return params.get('tab') === 'opciones' ? <ModifiersPage /> : <Products />;
}

function Products() {
  const { profile } = useAuth();
  const menu = useResource(profile?.tenant_id ?? null, (signal, tenantId) => fetchCatalog(tenantId, signal), { refreshMs: 60_000 });
  return <div className="mx-auto max-w-2xl">
    <PageHeader title="Carta" description="Precios y disponibilidad" />
    <div className="flex flex-col gap-stack">
      <Link to="?tab=opciones" className={buttonClass('secondary')}>Acompañamientos y extras</Link>
      {menu.error ? <ErrorState message="No pudimos cargar la carta. Revisa tu conexión." onRetry={menu.reload} />
        : !menu.data ? <LoadingState>Cargando la carta…</LoadingState>
          : !menu.data.products.length ? <EmptyState title="La carta aún no tiene productos" />
            : <MenuPicker catalog={menu.data} />}
    </div>
  </div>;
}
