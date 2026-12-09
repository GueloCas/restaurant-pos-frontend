import { useSearchParams } from 'react-router-dom';
import { CatalogPage } from '../features/catalog/CatalogPage';
import { ModifiersPage } from '../features/modifiers/ModifiersPage';

/** Carta de Administración y Caja: productos y, con ?tab=opciones, acompañamientos y extras. */
export function MenuPage() {
  const [params] = useSearchParams();
  return params.get('tab') === 'opciones' ? <ModifiersPage /> : <CatalogPage />;
}
