import { useRef, useState, type FormEvent } from 'react';
import { Modal } from '../../components/Modal';
import { Badge, Button, cardClass, Chips, EmptyState, ErrorState, Field, fieldClass, LoadingState, Notice, PageHeader } from '../../components/ui';
import { useAuth } from '../../context/auth-context';
import { hasPermission, roleLabels, type Role } from '../../lib/permissions';
import { supabase } from '../../lib/supabase';
import { useResource } from '../../lib/useResource';
import type { StaffMember } from '../dashboard/model';
import { InviteEmployee } from './InviteEmployee';
import { normalizeName, staffSaveError } from './model';
import { fetchStaffDirectory } from './service';

function StaffForm({ employee, own, onClose, onSaved }: { employee: StaffMember; own: boolean; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(employee.full_name);
  const [role, setRole] = useState<Role>(employee.role);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  async function save(event: FormEvent) {
    event.preventDefault();
    if (lock.current) return;
    lock.current = true; setBusy(true); setError('');
    try {
      const { error: failure } = await supabase.rpc('update_staff_profile', { p_id: employee.id, p_name: name.trim(), p_role: role, p_expected_name: employee.full_name, p_expected_role: employee.role });
      if (failure) throw failure;
      onSaved();
    } catch (failure) { setError(staffSaveError(failure)); }
    finally { lock.current = false; setBusy(false); }
  }
  return <Modal title="Editar empleado" busy={busy} onClose={onClose}>
    <form onSubmit={save} className="flex flex-col gap-stack">
      <Field label="Nombre"><input autoFocus required maxLength={100} value={name} disabled={busy} onChange={event => setName(event.target.value)} className={fieldClass} /></Field>
      <Field label="Rol"><select value={role} disabled={busy || own} onChange={event => setRole(event.target.value as Role)} className={fieldClass}>{Object.entries(roleLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
      <p className="m-0 text-sm text-muted">{own ? 'Puedes editar tu nombre. Tu cuenta conservará el acceso de administrador.' : 'El cajero supervisa pedidos y cobros. El administrador también gestiona precios, mesas y empleados.'}</p>
      {error && <Notice tone="danger">{error}</Notice>}
      <div className="flex flex-wrap justify-end gap-3"><Button disabled={busy} onClick={onClose}>Cancelar</Button><Button type="submit" variant="primary" disabled={busy || !name.trim()}>{busy ? 'Guardando…' : 'Guardar cambios'}</Button></div>
    </form>
  </Modal>;
}

type RoleFilter = Role | 'ALL';

/** Equipo del restaurante: nombres, roles y quién puede entrar. */
export function StaffPage() {
  const { profile, retryAuth } = useAuth();
  const staff = useResource(profile?.tenant_id ?? null, signal => fetchStaffDirectory(signal));
  const [notice, setNotice] = useState('');
  const [selected, setSelected] = useState<StaffMember | null>(null);
  const [search, setSearch] = useState('');
  const [role, setRole] = useState<RoleFilter>('ALL');
  const [inviting, setInviting] = useState(false);
  const [toggling, setToggling] = useState<string | null>(null);
  const [toggleError, setToggleError] = useState('');
  const lock = useRef(false);
  const canManage = hasPermission(profile?.role, 'manageStaff');
  const members = staff.data ?? [];

  async function toggleActive(employee: StaffMember) {
    if (lock.current) return;
    lock.current = true; setToggling(employee.id); setNotice(''); setToggleError('');
    try {
      const { error: failure } = await supabase.rpc('set_staff_active', { p_id: employee.id, p_active: !employee.is_active });
      if (failure) throw failure;
      setNotice(employee.is_active ? 'Empleado desactivado. Ya no puede acceder a los datos del restaurante.' : 'Empleado reactivado. Ya puede volver a acceder.');
    } catch { setToggleError('No pudimos confirmar el cambio de estado. Actualiza el equipo antes de reintentar.'); }
    finally { staff.reload(); lock.current = false; setToggling(null); }
  }
  const query = normalizeName(search.trim());
  const visible = members.filter(member => (role === 'ALL' || member.role === role) && normalizeName(member.full_name).includes(query));
  const active = members.filter(member => member.is_active).length;

  return <>
    <PageHeader title="Equipo" description={staff.data ? `${active} ${active === 1 ? 'persona activa' : 'personas activas'} de ${members.length}` : 'Nombres y roles de tu restaurante.'}
      actions={<Button variant="primary" onClick={() => { setNotice(''); setInviting(true); }}>Invitar empleado</Button>} />
    <div className="flex flex-col gap-stack">
      {notice && <Notice tone="success">{notice}</Notice>}
      {toggleError && <Notice tone="danger">{toggleError}</Notice>}
      {staff.error ? <ErrorState message="No pudimos cargar el equipo. Inténtalo nuevamente." onRetry={staff.reload} />
        : !staff.data ? <LoadingState>Cargando equipo…</LoadingState>
          : <>
            <div className="flex flex-col gap-2 md:flex-row md:items-end">
              <Field label="Buscar por nombre" className="md:w-72"><input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Nombre del empleado" className={fieldClass} /></Field>
              <Chips<RoleFilter> label="Rol" value={role} onChange={setRole} items={[{ value: 'ALL', label: 'Todos' }, ...(Object.entries(roleLabels) as [Role, string][]).map(([value, label]) => ({ value, label }))]} />
            </div>
            {!visible.length ? <EmptyState title="No hay empleados que coincidan" description="Prueba con otro nombre o cambia el rol." />
              : <ul aria-label="Equipo" className={`${cardClass} m-0 list-none overflow-hidden p-0`}>{visible.map(employee => <li key={employee.id} className="flex min-h-row flex-wrap items-center gap-x-4 gap-y-2 border-b border-border-soft px-pad py-2 last:border-b-0">
                <div className="min-w-0 flex-1 basis-48">
                  <p className="m-0 break-words font-semibold">{employee.full_name || 'Sin nombre'}{employee.id === profile?.id && <span className="ml-2 text-sm font-normal text-muted">(Tú)</span>}</p>
                  <p className="m-0 text-sm text-muted">{roleLabels[employee.role]}</p>
                </div>
                <span className="sm:min-w-32"><Badge tone={employee.is_active ? 'success' : 'danger'}>{employee.is_active ? 'Activo' : 'Desactivado'}</Badge></span>
                <div className="flex flex-wrap gap-2 sm:min-w-56 sm:justify-end">
                  <Button onClick={() => { setNotice(''); setSelected(employee); }} aria-label={`Editar a ${employee.full_name}`}>Editar</Button>
                  {canManage && employee.id !== profile?.id && <Button variant={employee.is_active ? 'danger' : 'secondary'} disabled={toggling !== null} onClick={() => void toggleActive(employee)} aria-label={`${employee.is_active ? 'Desactivar' : 'Activar'} a ${employee.full_name}`}>{toggling === employee.id ? 'Guardando…' : employee.is_active ? 'Desactivar' : 'Activar'}</Button>}
                </div>
              </li>)}</ul>}
          </>}
    </div>
    {inviting && <InviteEmployee onClose={() => setInviting(false)} onInvited={() => { setInviting(false); setNotice('Invitación enviada. El empleado recibirá un enlace para definir su contraseña.'); staff.reload(); }} />}
    {selected && <StaffForm employee={selected} own={selected.id === profile?.id} onClose={() => setSelected(null)} onSaved={() => { const own = selected.id === profile?.id; setSelected(null); setNotice('Datos del empleado actualizados.'); staff.reload(); if (own) retryAuth(); }} />}
  </>;
}
