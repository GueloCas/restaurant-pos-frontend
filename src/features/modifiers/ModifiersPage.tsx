import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Button, buttonClass, cardClass, EmptyState, ErrorState, LoadingState, Notice, PageHeader } from '../../components/ui';
import { useAuth } from '../../context/auth-context';
import { money } from '../../lib/format';
import { hasPermission } from '../../lib/permissions';
import { useResource } from '../../lib/useResource';
import { fetchModifiers, toggleOption, type Option } from './service';
import { ModifierForm, type ModifierEditor } from './ModifierForm';
import { modifierError } from './model';

/**
 * Grupos de acompañamientos y extras. Lo usan Administración (como pestaña de Carta, `embedded`), Salón y Caja,
 * donde el cajero marca opciones agotadas. Fuera de una pestaña lleva su título y el enlace para volver.
 */
export function ModifiersPage({ embedded = false }: { embedded?: boolean }) {
  const { profile } = useAuth();
  const tenantId = profile?.tenant_id;
  const canManage = hasPermission(profile?.role, 'manageCatalog');
  const canChange = hasPermission(profile?.role, 'changeAvailability');
  const modifiers = useResource(tenantId ?? null, (signal, id) => fetchModifiers(id, signal));
  const [editor, setEditor] = useState<ModifierEditor | null>(null);
  const [toggling, setToggling] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const busy = useRef(false);
  const data = modifiers.data;
  const toggle = async (option: Option) => {
    if (!tenantId || busy.current) return;
    busy.current = true; setToggling(option.id); setError(''); setNotice('');
    try { await toggleOption(tenantId, option); setNotice(`${option.name}: ${option.is_available === true ? 'no disponible' : 'disponible'}.`); }
    catch (failure) { setError(modifierError(failure)); }
    finally { modifiers.reload(); busy.current = false; setToggling(null); }
  };
  const newGroup = canManage && <Button variant="primary" disabled={!data || toggling !== null} onClick={() => setEditor({ kind: 'group' })}>Nuevo grupo</Button>;
  return <>
    {!embedded && <>
      <Link to="." className={buttonClass('ghost', 'md', 'mb-2')}>← Volver a los productos</Link>
      <PageHeader title="Acompañamientos y extras" description="Opciones compartidas para acompañamientos, preparaciones y agregados." actions={newGroup} />
    </>}
    {embedded && newGroup && <div className="mb-stack flex justify-end">{newGroup}</div>}
    <div className="flex flex-col gap-stack">
      {notice && <Notice tone="success">{notice}</Notice>}
      {error && <Notice tone="danger">{error}</Notice>}
      {modifiers.error ? <ErrorState message="No pudimos cargar las opciones de la carta." onRetry={modifiers.reload} />
        : !data ? <LoadingState>Cargando grupos y opciones…</LoadingState>
          : !data.groups.length ? <EmptyState title="Aún no hay grupos de opciones" description="Un grupo reúne opciones como acompañamientos o variedades de bebida." />
            : data.groups.map(group => {
              const options = data.options.filter(option => option.group_id === group.id);
              const available = options.filter(option => option.is_available === true).length;
              const linked = data.links.filter(link => link.modifier_group_id === group.id).length;
              return <section key={group.id} aria-labelledby={`group-${group.id}`} className={cardClass}>
                <div className="flex flex-wrap items-start justify-between gap-3 border-b-2 border-foreground px-pad py-3">
                  <div>
                    <h2 id={`group-${group.id}`} className="m-0 text-lg">{group.name}</h2>
                    <p className="m-0 text-sm text-muted">{group.min_selections ? `Obligatorio · mínimo ${group.min_selections}` : 'Opcional'} · máximo {group.max_selections} · {linked} {linked === 1 ? 'producto vinculado' : 'productos vinculados'}</p>
                  </div>
                  {canManage && <div className="flex flex-wrap gap-2">
                    <Button disabled={toggling !== null} onClick={() => setEditor({ kind: 'group', group })}>Editar grupo</Button>
                    <Button variant="soft" disabled={toggling !== null} onClick={() => setEditor({ kind: 'option', group })}>Nueva opción</Button>
                  </div>}
                </div>
                {available < group.min_selections && <p role="status" className="m-0 border-b border-border-soft bg-warning-soft px-pad py-2 text-sm text-warning">Este grupo necesita al menos {group.min_selections} opciones disponibles. Los productos vinculados no podrán completar la selección mientras falten opciones.</p>}
                {!options.length ? <p className="m-0 p-pad text-sm text-muted">Todavía no hay opciones en este grupo.</p>
                  : <ul className="m-0 list-none p-0">{options.map(option => <li key={option.id} className="flex min-h-row flex-wrap items-center justify-between gap-3 border-b border-border-soft px-pad py-2 last:border-b-0">
                    <div className="min-w-0">
                      <h3 className="m-0 break-words text-base">{option.name}</h3>
                      <p className="m-0 text-sm text-muted">{option.extra_price ? `+${money.format(option.extra_price)} por unidad` : 'Sin recargo'}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={option.is_available === true ? 'neutral' : 'danger'}>{option.is_available === true ? 'Disponible' : 'Agotada'}</Badge>
                      {canManage && <Button disabled={toggling !== null} onClick={() => setEditor({ kind: 'option', group, option })} aria-label={`Editar opción ${option.name}`}>Editar</Button>}
                      {canChange && <Button disabled={toggling !== null} onClick={() => void toggle(option)} aria-label={`${option.is_available === true ? 'Marcar agotada' : 'Marcar disponible'}: ${option.name}`}>{toggling === option.id ? 'Guardando…' : option.is_available === true ? 'Marcar agotada' : 'Marcar disponible'}</Button>}
                    </div>
                  </li>)}</ul>}
              </section>;
            })}
    </div>
    {canManage && tenantId && editor && <ModifierForm tenantId={tenantId} editor={editor} onClose={() => setEditor(null)} onSaved={() => { setEditor(null); setNotice('Configuración guardada.'); modifiers.reload(); }} />}
  </>;
}
