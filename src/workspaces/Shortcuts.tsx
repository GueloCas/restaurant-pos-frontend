import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { cardClass } from '../components/ui';
import { navIcons } from './navIcons';

/** Accesos directos de los inicios provisionales (hasta las fases 3 y 5). */
export function Shortcuts({ items }: { items: { path: string; title: string; description: string }[] }) {
  return <ul className="m-0 grid list-none gap-stack p-0 sm:grid-cols-2">{items.map(item => {
    const Icon = navIcons[item.path];
    return <li key={item.path}>
      <Link to={item.path} className={`${cardClass} flex h-full min-h-row items-center gap-3 p-pad hover:border-foreground`}>
        {Icon && <Icon aria-hidden="true" className="size-6 shrink-0" />}
        <span className="min-w-0 flex-1"><span className="block font-bold">{item.title}</span><span className="block text-sm text-muted">{item.description}</span></span>
        <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted" />
      </Link>
    </li>;
  })}</ul>;
}
