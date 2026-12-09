import { useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button, buttonClass, cardClass, Chips, EmptyState, ErrorState, fieldClass, LoadingState, PageHeader } from '../../../components/ui';
import { useAuth } from '../../../context/auth-context';
import { catalogError } from '../../../features/catalog/model';
import { changeProductAvailability, fetchCatalog, type Product } from '../../../features/catalog/service';
import { ModifiersPage } from '../../../features/modifiers/ModifiersPage';
import { filterProducts } from '../../../features/orders/model';
import { hasPermission } from '../../../lib/permissions';
import { useResource } from '../../../lib/useResource';

/** Marcar productos agotados. Con ?tab=opciones, lo mismo para acompañamientos y extras. */
export function Availability() {
  const [params] = useSearchParams();
  return params.get('tab') === 'opciones' ? <ModifiersPage /> : <Products />;
}

type Filter = 'all' | 'out';

function Products() {
  const { profile } = useAuth();
  const tenantId = profile?.tenant_id;
  const catalog = useResource(tenantId ?? null, (signal, id) => fetchCatalog(id, signal), { refreshMs: 30_000 });
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [toggling, setToggling] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const busy = useRef(false);
  const canChange = hasPermission(profile?.role, 'changeAvailability');
  const data = catalog.data;
  const out = data?.products.filter(product => product.is_available !== true).length ?? 0;
  const visible = filterProducts(data?.products ?? [], search, '').filter(product => filter === 'all' || product.is_available !== true);

  const toggle = async (product: Product) => {
    if (!tenantId || busy.current) return;
    busy.current = true; setToggling(product.id); setError(''); setNotice('');
    try { await changeProductAvailability(tenantId, product); setNotice(`${product.name}: ${product.is_available === true ? 'agotado' : 'disponible'}.`); }
    catch (failure) { setError(catalogError(failure)); }
    finally { catalog.reload(); busy.current = false; setToggling(null); }
  };

  return <>
    <PageHeader title="Agotados" description={data ? `${out} ${out === 1 ? 'producto agotado' : 'productos agotados'} de ${data.products.length}` : undefined}
      actions={<Link to="?tab=opciones" className={buttonClass('secondary')}>Acompañamientos y extras</Link>} />
    {notice && <p role="status" className="mb-stack rounded-lg bg-success-soft p-3 text-success">{notice}</p>}
    {error && <p role="alert" className="mb-stack rounded-lg bg-danger-soft p-3 text-danger">{error}</p>}
    {catalog.error ? <ErrorState message="No pudimos cargar los productos. Revisa tu conexión." onRetry={catalog.reload} />
      : !data ? <LoadingState>Cargando productos…</LoadingState>
        : <>
          <div className="mb-stack flex flex-col gap-2 md:flex-row md:items-center">
            <input type="search" aria-label="Buscar producto" placeholder="Buscar producto" value={search} onChange={event => setSearch(event.target.value)} className={`${fieldClass} md:max-w-sm`} />
            <Chips<Filter> label="Productos a mostrar" value={filter} onChange={setFilter} items={[{ value: 'all', label: 'Todos' }, { value: 'out', label: `Solo agotados (${out})` }]} />
          </div>
          {!visible.length ? <EmptyState title={filter === 'out' && !search ? 'No hay productos agotados' : 'No hay coincidencias'}
            action={search || filter !== 'all' ? <Button onClick={() => { setSearch(''); setFilter('all'); }}>Ver todos</Button> : undefined} />
            : <ul className={`${cardClass} m-0 list-none divide-y divide-border-soft p-0`}>{visible.map(product => {
              const available = product.is_available === true;
              return <li key={product.id} className="flex min-h-row items-center justify-between gap-3 px-pad py-2">
                <span className="min-w-0">
                  <span className="block break-words font-semibold">{product.name}</span>
                  <span className="block text-sm text-muted">{data.categories.find(category => category.id === product.category_id)?.name ?? 'Sin categoría'}</span>
                </span>
                {canChange && <button type="button" role="switch" aria-checked={available} aria-label={`${product.name} disponible`} disabled={toggling !== null || catalog.loading} onClick={() => void toggle(product)}
                  className="flex min-h-control shrink-0 cursor-pointer items-center gap-3 rounded-lg disabled:cursor-wait disabled:opacity-60">
                  <span className={`w-24 text-right text-xs font-bold uppercase tracking-wide ${available ? 'text-muted' : 'text-danger'}`}>{toggling === product.id ? 'Guardando…' : available ? 'Disponible' : 'Agotado'}</span>
                  <span aria-hidden="true" className={`flex h-7 w-12 items-center rounded-full border px-0.5 ${available ? 'justify-end border-primary bg-primary' : 'justify-start border-danger bg-danger-soft'}`}>
                    <span className={`size-5 rounded-full ${available ? 'bg-primary-foreground' : 'bg-danger'}`} />
                  </span>
                </button>}
              </li>;
            })}</ul>}
        </>}
  </>;
}
