import { useRef, useState } from 'react';
import { CircleUser, LogOut } from 'lucide-react';
import { useAuth } from '../context/auth-context';
import { roleLabels } from '../lib/permissions';
import { Button } from '../components/ui';
import { Dropdown, type DropdownPosition } from './Dropdown';

export function AccountMenu({ position, variant = 'icon', className = '' }: { position: DropdownPosition; variant?: 'icon' | 'full' | 'compact'; className?: string }) {
  const { profile, user, signOut } = useAuth();
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState('');
  const busy = useRef(false);
  const name = profile?.full_name.trim() || user?.email || 'Tu cuenta';
  const leave = async () => {
    if (busy.current) return;
    busy.current = true; setLeaving(true); setError('');
    try { await signOut(); }
    catch { setError('No pudimos cerrar la sesión. Inténtalo nuevamente.'); }
    finally { busy.current = false; setLeaving(false); }
  };
  const triggerClass = variant === 'full' ? 'w-full justify-start' : variant === 'compact' ? 'w-full flex-col gap-1 px-1! text-xs!' : 'min-w-control px-0!';
  return <Dropdown label={`Cuenta de ${name}`} position={position} className={className} triggerClassName={triggerClass}
    trigger={<><CircleUser aria-hidden="true" className="size-6 shrink-0" />{variant === 'full' && <span className="truncate">{name}</span>}{variant === 'compact' && <span>Cuenta</span>}</>}>
    <div className="border-b border-border-soft px-3 py-2">
      <p className="m-0 break-words font-semibold">{name}</p>
      {profile && <p className="m-0 text-sm text-muted">{roleLabels[profile.role]}</p>}
    </div>
    {error && <p role="alert" className="mx-1 mt-2 rounded-lg bg-danger-soft p-3 text-sm text-danger">{error}</p>}
    <Button variant="ghost" onClick={leave} disabled={leaving} className="mt-1 w-full justify-start no-underline!"><LogOut aria-hidden="true" className="size-4" />{leaving ? 'Cerrando sesión…' : 'Cerrar sesión'}</Button>
  </Dropdown>;
}
