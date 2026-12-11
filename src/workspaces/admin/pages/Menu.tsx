import { useId, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Badge, Button, cardClass, Chips, EmptyState, ErrorState, Field, figureClass, fieldClass, LoadingState, Notice, PageHeader, Tabs, tabPanelProps } from '../../../components/ui';
import { useAuth } from '../../../context/auth-context';
import { catalogError } from '../../../features/catalog/model';
import { changeProductAvailability, fetchCatalog, type Catalog, type Product } from '../../../features/catalog/service';
import { ProductForm } from '../../../features/catalog/ProductForm';
import { ModifiersPage } from '../../../features/modifiers/ModifiersPage';
import { ProductGroupsForm } from '../../../features/modifiers/ProductGroupsForm';
import { filterProducts } from '../../../features/orders/model';
import { money } from '../../../lib/format';
import { useResource } from '../../../lib/useResource';
import { Categories } from './Categories';

type Tab = 'productos' | 'categorias' | 'opciones';
const tabs = [{ value: 'productos', label: 'Productos' }, { value: 'categorias', label: 'Categorías' }, { value: 'opciones', label: 'Opciones y extras' }] as const;
const isTab = (value: string | null): value is Tab => tabs.some(tab => tab.value === value);

/** Carta: productos, categorías (con destino de impresión) y opciones y extras. La pestaña vive en ?tab=. */
export function Menu() {
  const { profile } = useAuth();
  const tenantId = profile?.tenant_id ?? null;
  const [params, setParams] = useSearchParams();
  const id = useId();
  const requested = params.get('tab');
  const tab: Tab = isTab(requested) ? requested : 'productos';
  const catalog = useResource(tenantId, (signal, tenant) => fetchCatalog(tenant, signal));
  const data = catalog.data;
  const choose = (value: Tab) => setParams(value === 'productos' ? {} : { tab: value }, { replace: true });

  return <>
    <PageHeader title="Carta" description={data ? `${data.products.length} ${data.products.length === 1 ? 'producto' : 'productos'} en ${data.categories.length} ${data.categories.length === 1 ? 'categoría' : 'categorías'}` : 'Productos, categorías y opciones.'} />
    <Tabs id={id} label="Secciones de la carta" items={[...tabs]} value={tab} onChange={choose} />
    <div {...tabPanelProps(id, tab)} className="focus:outline-none">
      {tab === 'opciones' ? <ModifiersPage embedded />
        : catalog.error ? <ErrorState message="No pudimos cargar la carta. Revisa tu conexión e inténtalo nuevamente." onRetry={catalog.reload} />
          : !data || !tenantId ? <LoadingState>Cargando la carta…</LoadingState>
            : tab === 'productos' ? <Products tenantId={tenantId} catalog={data} reload={catalog.reload} loading={catalog.loading} />
              : <Categories tenantId={tenantId} catalog={data} reload={catalog.reload} />}
    </div>
  </>;
}

type Filter = 'all' | 'out';

function Products({ tenantId, catalog, reload, loading }: { tenantId: string; catalog: Catalog; reload: () => void; loading: boolean }) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [editor, setEditor] = useState<{ kind: 'product'; product?: Product } | { kind: 'groups'; product: Product } | null>(null);
  const [toggling, setToggling] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const busy = useRef(false);
  const out = catalog.products.filter(product => product.is_available !== true).length;
  const visible = filterProducts(catalog.products, search, category).filter(product => filter === 'all' || product.is_available !== true);
  const categoryName = (id: string) => catalog.categories.find(item => item.id === id)?.name ?? 'Sin categoría';

  const toggle = async (product: Product) => {
    if (busy.current) return;
    busy.current = true; setToggling(product.id); setError(''); setNotice('');
    try { await changeProductAvailability(tenantId, product); setNotice(`${product.name}: ${product.is_available === true ? 'agotado' : 'disponible'}.`); }
    catch (failure) { setError(catalogError(failure)); }
    finally { reload(); busy.current = false; setToggling(null); }
  };
  const saved = (message: string) => { setEditor(null); setNotice(message); setError(''); reload(); };

  return <div className="flex flex-col gap-stack">
    {!catalog.categories.length && <Notice tone="info">Crea tu primera categoría para empezar a agregar productos.</Notice>}
    {notice && <Notice tone="success">{notice}</Notice>}
    {error && <Notice tone="danger">{error}</Notice>}
    <div className="flex flex-col gap-2 md:flex-row md:items-end">
      <Field label="Buscar producto" className="md:w-72"><input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Por ejemplo, hamburguesa" className={fieldClass} /></Field>
      <Field label="Categoría" className="md:w-56"><select value={category} onChange={event => setCategory(event.target.value)} className={fieldClass}><option value="">Todas las categorías</option>{catalog.categories.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
      <Chips<Filter> label="Productos a mostrar" value={filter} onChange={setFilter} items={[{ value: 'all', label: 'Todos' }, { value: 'out', label: `Solo agotados (${out})` }]} />
      <Button variant="primary" className="md:ml-auto" disabled={!catalog.categories.length || toggling !== null} onClick={() => { setNotice(''); setEditor({ kind: 'product' }); }}>Nuevo producto</Button>
    </div>
    {!catalog.products.length ? <EmptyState title="Tu carta aún no tiene productos" description="Agrega el primero con «Nuevo producto»." />
      : !visible.length ? <EmptyState title="No hay coincidencias" description="Prueba con otro nombre o cambia los filtros." action={<Button onClick={() => { setSearch(''); setCategory(''); setFilter('all'); }}>Limpiar filtros</Button>} />
        : <>
          <p role="status" className="m-0 text-sm text-muted">{visible.length} de {catalog.products.length} productos</p>
          <ul className={`${cardClass} m-0 list-none overflow-hidden p-0`}>{visible.map(product => <li key={product.id} className="flex min-h-row flex-wrap items-center gap-x-4 gap-y-2 border-b border-border-soft px-pad py-2 last:border-b-0">
            <div className="min-w-0 flex-1 basis-56">
              <p className="m-0 break-words font-semibold">{product.name}</p>
              <p className="m-0 text-sm text-muted">{categoryName(product.category_id)}</p>
            </div>
            <span className={`${figureClass} sm:min-w-24 sm:text-right text-lg`}>{money.format(product.price)}</span>
            <span className="sm:min-w-28"><Badge tone={product.is_available === true ? 'neutral' : 'danger'}>{product.is_available === true ? 'Disponible' : 'Agotado'}</Badge></span>
            <div className="flex flex-wrap gap-2">
              <Button disabled={toggling !== null || loading} onClick={() => { setNotice(''); setEditor({ kind: 'product', product }); }} aria-label={`Editar ${product.name}`}>Editar</Button>
              <Button disabled={toggling !== null || loading} onClick={() => { setNotice(''); setEditor({ kind: 'groups', product }); }} aria-label={`Opciones de ${product.name}`}>Opciones</Button>
              <Button className="sm:min-w-44" disabled={toggling !== null || loading} onClick={() => void toggle(product)} aria-label={`${product.is_available === true ? 'Marcar agotado' : 'Marcar disponible'}: ${product.name}`}>{toggling === product.id ? 'Guardando…' : product.is_available === true ? 'Marcar agotado' : 'Marcar disponible'}</Button>
            </div>
          </li>)}</ul>
        </>}
    {editor?.kind === 'product' && <ProductForm tenantId={tenantId} categories={catalog.categories} product={editor.product} onClose={() => setEditor(null)} onSaved={() => saved('Producto guardado en la carta.')} />}
    {editor?.kind === 'groups' && <ProductGroupsForm tenantId={tenantId} product={editor.product} onClose={() => setEditor(null)} onSaved={() => saved('Opciones del producto guardadas.')} />}
  </div>;
}
