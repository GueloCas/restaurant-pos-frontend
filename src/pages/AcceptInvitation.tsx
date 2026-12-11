import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/auth-context';
import { supabase } from '../lib/supabase';
import { PublicPanel, PublicShell } from '../components/PublicShell';
import { Button, buttonClass, Field, fieldClass, Notice } from '../components/ui';

export function AcceptInvitation() {
  const { session, loading } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent) {
    event.preventDefault(); setError('');
    if (password !== confirmation) { setError('Las contraseñas no coinciden.'); return; }
    if (busy) return;
    setBusy(true);
    try {
      const { error: failure } = await supabase.auth.updateUser({ password });
      if (failure) { setError('No pudimos guardar la contraseña. Usa al menos 12 caracteres y comprueba que el enlace siga vigente.'); return; }
      navigate('/inicio', { replace: true });
    } catch { setError('No pudimos conectar. Inténtalo nuevamente.'); }
    finally { setBusy(false); }
  }
  return <PublicShell><PublicPanel label="Invitación">
    <h1 className="m-0 text-title">Bienvenido al equipo</h1>
    {loading ? <p role="status" className="mb-0 mt-5 text-muted">Validando invitación…</p> : !session ? <div className="mt-5 text-muted"><p className="mt-0">Abre el enlace de tu correo de invitación. Si venció o ya fue utilizado, contacta al administrador.</p><Link to="/login" className={buttonClass('secondary', 'md', 'mt-2')}>Ir a iniciar sesión</Link></div> : <form onSubmit={submit} aria-busy={busy} className="mt-5 flex flex-col gap-5">
      <p className="m-0 text-muted">Define tu contraseña para ingresar con {session.user.email}.</p>
      <Field label="Contraseña" hint="Usa al menos 12 caracteres."><input type="password" autoComplete="new-password" minLength={12} maxLength={128} required disabled={busy} value={password} onChange={event => setPassword(event.target.value)} className={fieldClass} /></Field>
      <Field label="Repite la contraseña"><input type="password" autoComplete="new-password" minLength={12} maxLength={128} required disabled={busy} value={confirmation} onChange={event => setConfirmation(event.target.value)} className={fieldClass} /></Field>
      {error && <Notice tone="danger">{error}</Notice>}
      <Button type="submit" variant="primary" size="lg" disabled={busy} className="w-full">{busy ? 'Guardando…' : 'Guardar y entrar'}</Button>
    </form>}
  </PublicPanel></PublicShell>;
}
