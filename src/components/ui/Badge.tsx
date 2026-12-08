import type { ReactNode } from 'react';
import { toneClass, type Tone } from './styles';

export function Badge({ tone = 'neutral', children, className = '' }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${toneClass[tone]} ${className}`.trim()}>{children}</span>;
}
