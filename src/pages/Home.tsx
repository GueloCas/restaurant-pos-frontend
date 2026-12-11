import { Link } from 'react-router-dom';
import { ClipboardList, LayoutGrid, Wallet } from 'lucide-react';
import { useAuth } from '../context/auth-context';
import { PublicPanel, PublicShell } from '../components/PublicShell';
import { buttonClass } from '../components/ui';

const spaces = [
  { icon: LayoutGrid, name: 'Salón', text: 'Abre mesas, toma pedidos y envíalos a cocina o barra desde el celular.' },
  { icon: Wallet, name: 'Caja', text: 'Cobra cuentas, lleva el turno y marca lo que se agotó.' },
  { icon: ClipboardList, name: 'Administración', text: 'Mira el día, ordena la carta, el equipo y las ventas.' },
];

export const Home = () => {
  const { session } = useAuth();

  return (
    <PublicShell wide>
      <PublicPanel label="Gestión de restaurantes">
        <h1 className="m-0 text-title">Mesas, pedidos y caja en un solo lugar</h1>
        <p className="mb-0 mt-3 text-lg text-muted">Cada persona del equipo entra a su espacio de trabajo: Salón, Caja o Administración.</p>
        <ul className="m-0 mt-6 grid list-none gap-3 p-0 sm:grid-cols-3">
          {spaces.map(({ icon: Icon, name, text }) => <li key={name} className="rounded-lg bg-background p-4">
            <Icon aria-hidden="true" className="size-6" />
            <h2 className="mb-1 mt-3 text-lg">{name}</h2>
            <p className="m-0 text-sm text-muted">{text}</p>
          </li>)}
        </ul>
        <div className="mt-8">
          {session
            ? <Link to="/inicio" className={buttonClass('primary', 'lg', 'w-full sm:w-auto')}>Ir a mi espacio de trabajo</Link>
            : <Link to="/login" className={buttonClass('primary', 'lg', 'w-full sm:w-auto')}>Iniciar sesión</Link>}
        </div>
      </PublicPanel>
    </PublicShell>
  );
};
