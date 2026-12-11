import { useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card, ErrorState, Field, fieldClass, LoadingState, Notice, PageHeader } from '../../../components/ui';
import { useAuth } from '../../../context/auth-context';
import { catalogError } from '../../../features/catalog/model';
import { fetchCatalog, saveCategory, type Category } from '../../../features/catalog/service';
import { defaultStaleOrderHours } from '../../../features/dashboard/model';
import { parseStaleHours, restaurantNameLimit, settingsError, staleHoursText, validRestaurantName } from '../../../features/settings/model';
import { fetchTenant, saveTenant, type Tenant } from '../../../features/settings/service';
import { useResource } from '../../../lib/useResource';

/** Configuración del restaurante: nombre, umbral de "pedido olvidado" y destino de impresión de cada categoría. */
export function Settings() {
  const { profile } = useAuth();
  const tenantId = profile?.tenant_id ?? null;
  const tenant = useResource(tenantId, (signal, id) => fetchTenant(id, signal));
  return <>
    <PageHeader title="Configuración" description="Datos del restaurante y avisos." />
    {tenant.error ? <ErrorState message="No pudimos cargar la configuración. Revisa tu conexión." onRetry={tenant.reload} />
      : !tenant.data || !tenantId ? <LoadingState>Cargando configuración…</LoadingState>
        : <div className="flex max-w-3xl flex-col gap-stack">
          <RestaurantForm tenant={tenant.data} onSaved={tenant.reload} />
          <PrintDestinations tenantId={tenantId} />
        </div>}
  </>;
}

function RestaurantForm({ tenant, onSaved }: { tenant: Tenant; onSaved: () => void }) {
  const [name, setName] = useState(tenant.name);
  const [hours, setHours] = useState(staleHoursText(tenant.settings));
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const busy = useRef(false);
  const parsed = parseStaleHours(hours);
  const valid = validRestaurantName(name) && parsed !== null;
  const changed = name.trim() !== tenant.name || hours !== staleHoursText(tenant.settings);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!valid || parsed === null || !changed || busy.current) return;
    busy.current = true; setSaving(true); setError(''); setNotice('');
    try { await saveTenant(tenant.id, name, parsed); setNotice('Configuración guardada.'); onSaved(); }
    catch (failure) { setError(settingsError(failure)); }
    finally { busy.current = false; setSaving(false); }
  };
  return <Card aria-labelledby="restaurant-title">
    <h2 id="restaurant-title" className="m-0 mb-3 text-lg">Restaurante</h2>
    <form onSubmit={submit}><fieldset disabled={saving} className="m-0 flex min-w-0 flex-col gap-stack border-0 p-0">
      <Field label="Nombre del restaurante"><input value={name} onChange={event => setName(event.target.value)} required maxLength={restaurantNameLimit} className={fieldClass} /></Field>
      <Field label="Pedido olvidado después de (horas)" hint={`Un pedido abierto hace más horas que esto aparece como alerta en el Resumen. Entero de 1 a 168; si no se configura, ${defaultStaleOrderHours}.`}>
        <input type="number" inputMode="numeric" min="1" max="168" step="1" required value={hours} onChange={event => setHours(event.target.value)} aria-invalid={hours !== '' && parsed === null} className={`${fieldClass} sm:max-w-40`} />
      </Field>
      {hours !== '' && parsed === null && <Notice tone="danger">Ingresa un número entero de horas entre 1 y 168.</Notice>}
      {notice && <Notice tone="success">{notice}</Notice>}
      {error && <Notice tone="danger">{error}</Notice>}
      <div><Button type="submit" variant="primary" disabled={saving || !valid || !changed}>{saving ? 'Guardando…' : 'Guardar cambios'}</Button></div>
    </fieldset></form>
  </Card>;
}

const destinations = [{ value: 'KITCHEN', label: 'Cocina' }, { value: 'BAR', label: 'Barra' }] as const;

function PrintDestinations({ tenantId }: { tenantId: string }) {
  const catalog = useResource(tenantId, (signal, id) => fetchCatalog(id, signal));
  const [saving, setSaving] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const busy = useRef(false);
  const change = async (category: Category, value: 'KITCHEN' | 'BAR') => {
    if (busy.current || value === category.print_destination) return;
    busy.current = true; setSaving(category.id); setNotice(''); setError('');
    try { await saveCategory(tenantId, category.id, { name: category.name, print_destination: value, sort_order: category.sort_order ?? 0 }, category); setNotice(`${category.name}: ahora sale en ${value === 'BAR' ? 'barra' : 'cocina'}.`); }
    catch (failure) { setError(catalogError(failure)); }
    finally { catalog.reload(); busy.current = false; setSaving(null); }
  };
  return <Card aria-labelledby="print-title">
    <h2 id="print-title" className="m-0 mb-1 text-lg">Destino de las comandas</h2>
    <p className="m-0 mb-3 text-sm text-muted">Decide si la comanda de cada categoría sale en cocina o en barra. Aplica a los envíos nuevos. Para cambiar nombres u orden, ve a <Link to="/admin/carta?tab=categorias" className="font-semibold underline">Carta › Categorías</Link>.</p>
    {notice && <Notice tone="success" className="mb-3">{notice}</Notice>}
    {error && <Notice tone="danger" className="mb-3">{error}</Notice>}
    {catalog.error ? <ErrorState message="No pudimos cargar las categorías." onRetry={catalog.reload} />
      : !catalog.data ? <p role="status" className="m-0 text-sm text-muted">Cargando categorías…</p>
        : !catalog.data.categories.length ? <p className="m-0 text-sm text-muted">Todavía no hay categorías.</p>
          : <ul className="m-0 list-none p-0">{catalog.data.categories.map(category => <li key={category.id} className="flex min-h-row flex-wrap items-center justify-between gap-3 border-b border-border-soft py-2 last:border-b-0">
            <span className="min-w-0 break-words font-semibold">{category.name}</span>
            <select aria-label={`Destino de ${category.name}`} value={category.print_destination} disabled={saving !== null} onChange={event => void change(category, event.target.value === 'BAR' ? 'BAR' : 'KITCHEN')} className={`${fieldClass} sm:w-40`}>
              {destinations.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
          </li>)}</ul>}
  </Card>;
}
