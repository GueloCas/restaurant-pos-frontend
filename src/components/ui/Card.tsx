import type { HTMLAttributes } from 'react';
import { cardClass } from './styles';

const paddings = { none: '', md: 'p-pad', lg: 'p-6 sm:p-8' } as const;

export function Card({ padding = 'md', className = '', ...props }: HTMLAttributes<HTMLElement> & { padding?: keyof typeof paddings }) {
  return <section className={[cardClass, paddings[padding], className].filter(Boolean).join(' ')} {...props} />;
}
