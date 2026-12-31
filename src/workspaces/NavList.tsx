import { Link, useLocation } from 'react-router-dom';
import type { NavItem } from '../lib/workspaces';
import { navIcons } from './navIcons';

// La navegación activa se marca en tinta (peso, fondo y línea); nunca en ámbar ni en verde.
const styles = {
  /** Menú lateral de Administración. */
  side: {
    list: 'flex flex-col gap-1',
    item: 'min-h-control gap-3 border-l-[3px] px-3 text-base',
    active: 'border-foreground bg-primary-soft font-bold text-foreground',
    idle: 'border-transparent font-medium text-muted hover:bg-primary-soft hover:text-foreground',
  },
  /** Menú lateral compacto de Caja. */
  compact: {
    list: 'flex flex-col gap-1',
    item: 'min-h-row flex-col justify-center gap-1 border-l-[3px] px-1 text-center text-xs',
    active: 'border-foreground bg-primary-soft font-bold text-foreground',
    idle: 'border-transparent font-medium text-muted hover:bg-primary-soft hover:text-foreground',
  },
  /** Barra inferior (Salón, y Caja en pantallas angostas). */
  bottom: {
    list: 'grid auto-cols-fr grid-flow-col',
    item: 'min-h-control-lg flex-col justify-center gap-1 border-t-[3px] px-1 py-2 text-center text-xs',
    active: 'border-foreground font-bold text-foreground',
    idle: 'border-transparent font-medium text-muted hover:text-foreground',
  },
} as const;

/** `counts` pone un contador sobre el ítem de esa ruta (solo si es mayor que 0). */
export function NavList({ items, variant, counts, onNavigate }: { items: NavItem[]; variant: keyof typeof styles; counts?: Record<string, number>; onNavigate?: () => void }) {
  const { pathname } = useLocation();
  const path = pathname.replace(/\/+$/, '');
  const within = (base: string) => path === base || path.startsWith(`${base}/`);
  const style = styles[variant];
  return <nav aria-label="Navegación principal">
    <ul className={`m-0 list-none p-0 ${style.list}`}>{items.map(item => {
      const active = (item.end ? path === item.path : within(item.path)) || (item.also !== undefined && within(item.also));
      const Icon = navIcons[item.path];
      const count = counts?.[item.path] ?? 0;
      return <li key={item.path}>
        <Link to={item.path} onClick={onNavigate} aria-current={active ? 'page' : undefined} className={`flex items-center ${style.item} ${active ? style.active : style.idle}`}>
          {Icon && <Icon aria-hidden="true" className="size-5 shrink-0" strokeWidth={active ? 2.5 : 2} />}
          <span>{item.label}</span>
          {count > 0 && <span className="rounded-full bg-attention px-2 text-xs font-bold text-foreground">{count}<span className="sr-only"> pendientes</span></span>}
        </Link>
      </li>;
    })}</ul>
  </nav>;
}
