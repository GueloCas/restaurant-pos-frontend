import { useRef, useState, type FormEvent } from 'react';
import { Modal } from '../../components/Modal';
import { Button, Field, fieldClass, Notice } from '../../components/ui';
import { supabase } from '../../lib/supabase';
import { roleLabels, type Role } from '../../lib/permissions';
import { inviteError } from './model';

export function InviteEmployee({ onClose, onInvited }: { onClose: () => void; onInvited: () => void }) {
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<Role>('WAITER');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (lock.current) return;
    lock.current = true; setBusy(true); setError('');
    try {
      const { data, error: failure } = await supabase.functions.invoke('invite-employee', { body: { email: email.trim(), name: name.trim(), role } });
      if (failure || data?.code !== 'INVITED') {
        let code = data?.code;
        if (failure && 'context' in failure && failure.context instanceof Response) {
          try { code = (await failure.context.json()).code; } catch { /* Keep the generic message for network errors. */ }
        }
        setError(inviteError(code));
        return;
      }
      onInvited();
    } catch { setError('No pudimos confirmar el envío. Revisa la conexión y el correo del empleado antes de reintentar.'); }
    finally { lock.current = false; setBusy(false); }
  }
  return <Modal title="Invitar empleado" busy={busy} onClose={onClose}><form onSubmit={submit} className="flex flex-col gap-stack">
    <p className="m-0 text-muted">El empleado recibirá un enlace para definir su contraseña y acceder al restaurante.</p>
    <Field label="Nombre"><input autoFocus required maxLength={100} disabled={busy} value={name} onChange={event => setName(event.target.value)} className={fieldClass} /></Field>
    <Field label="Correo electrónico"><input type="email" required maxLength={254} disabled={busy} value={email} onChange={event => setEmail(event.target.value)} className={fieldClass} /></Field>
    <Field label="Rol"><select disabled={busy} value={role} onChange={event => setRole(event.target.value as Role)} className={fieldClass}>{Object.entries(roleLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
    {role === 'ADMIN' && <Notice tone="info">Esta persona podrá administrar empleados, precios y la configuración del restaurante.</Notice>}
    {error && <Notice tone="danger">{error}</Notice>}
    <Button type="submit" variant="primary" size="lg" disabled={busy || !name.trim()}>{busy ? 'Enviando invitación…' : 'Enviar invitación'}</Button>
  </form></Modal>;
}
