import { useState, type FormEvent } from 'react';
import { Navigate } from 'react-router-dom';
import { authService } from '../lib/services/auth';
import { useAuth } from '../context/auth-context';
import { PublicPanel, PublicShell } from '../components/PublicShell';
import { Button, Field, fieldClass, Notice } from '../components/ui';

export const Login = () => {
  const { session, loading: sessionLoading, authError, retryAuth } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [loading, setLoading] = useState(false);

  if (sessionLoading) return <PublicShell><PublicPanel label="Iniciar sesión"><p role="status" className="m-0 text-muted">Verificando sesión…</p></PublicPanel></PublicShell>;
  if (session) return <Navigate to="/inicio" replace />;

  const handleLogin = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg('');
    try {
      const { error } = await authService.signInWithPassword({ email: email.trim(), password });
      if (error) {
        setErrorMsg(error.code === 'invalid_credentials'
          ? 'El correo o la contraseña no son correctos.'
          : error.code === 'email_not_confirmed'
            ? 'Confirma tu correo electrónico antes de ingresar.'
            : 'No pudimos iniciar sesión. Revisa tus datos e inténtalo nuevamente.');
      }
    } catch {
      setErrorMsg('No pudimos conectar. Revisa tu conexión e inténtalo nuevamente.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <PublicShell>
      <PublicPanel label="Iniciar sesión">
        <h1 className="m-0 text-title">Entra a tu espacio de trabajo</h1>
        <p className="mb-6 mt-2 text-muted">Ingresa con la cuenta de tu restaurante.</p>
        <form onSubmit={handleLogin} aria-busy={loading} className="flex flex-col gap-5">
          {authError && <div role="alert" className="rounded-lg bg-warning-soft p-3 text-sm text-warning"><p className="m-0">{authError}</p><Button variant="secondary" className="mt-3" onClick={retryAuth}>Reintentar</Button></div>}
          <Field label="Correo electrónico">
            <input name="email" type="email" autoComplete="username" placeholder="nombre@restaurante.cl" value={email} onChange={e => setEmail(e.target.value)} required disabled={loading} className={fieldClass} />
          </Field>
          <div>
            <label htmlFor="password" className="mb-1 block text-sm font-semibold">Contraseña</label>
            <div className="relative">
              <input id="password" name="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" placeholder="Ingresa tu contraseña" value={password} onChange={e => setPassword(e.target.value)} required disabled={loading} className={`${fieldClass} pr-24`} />
              <button type="button" aria-controls="password" aria-pressed={showPassword} onClick={() => setShowPassword(!showPassword)} className="absolute inset-y-0 right-0 min-w-20 cursor-pointer rounded-lg px-3 text-sm font-semibold underline hover:bg-primary-soft">{showPassword ? 'Ocultar' : 'Mostrar'}</button>
            </div>
          </div>
          {errorMsg && <Notice tone="danger">{errorMsg}</Notice>}
          <Button type="submit" variant="primary" size="lg" disabled={loading} className="w-full">{loading ? 'Ingresando…' : 'Ingresar'}</Button>
        </form>
        <p className="mb-0 mt-6 text-sm text-muted">¿Necesitas una cuenta o ayuda para ingresar? Contacta al administrador de tu restaurante.</p>
      </PublicPanel>
    </PublicShell>
  );
};
