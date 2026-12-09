import type { ReactNode } from 'react';
import { toneClass, type Tone } from './styles';

// Marca cuadrada antes del texto: el estado no depende solo del color. En "warning" la marca es ámbar.
const marker = "before:size-2.5 before:shrink-0 before:rounded-[2px] before:bg-current before:content-['']";

export function Badge({ tone = 'neutral', children, className = '' }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <span className={`inline-flex items-center gap-2 rounded-md px-2 py-1 text-xs font-bold uppercase tracking-wide ${tone === 'attention' ? '' : marker} ${tone === 'warning' ? 'before:bg-attention' : ''} ${toneClass[tone]} ${className}`.replace(/\s+/g, ' ').trim()}>{children}</span>;
}
