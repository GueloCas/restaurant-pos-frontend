// Clases compartidas por las primitivas de UI, sobre los tokens de index.css. Reglas de uso en docs/DESIGN.md.
export type ButtonVariant = 'primary' | 'secondary' | 'soft' | 'danger' | 'ghost' | 'go';
export type ButtonSize = 'md' | 'lg';

const base = 'inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg border font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50';
const variants: Record<ButtonVariant, string> = {
  primary: 'border-primary bg-primary text-primary-foreground enabled:hover:bg-primary-hover enabled:active:bg-primary-active',
  secondary: 'border-foreground bg-surface text-foreground enabled:hover:bg-primary-soft',
  soft: 'border-border bg-primary-soft text-foreground enabled:hover:border-foreground',
  danger: 'border-danger bg-surface text-danger enabled:hover:bg-danger-soft',
  ghost: 'border-transparent text-foreground underline enabled:hover:bg-primary-soft',
  /** Solo para cobrar o confirmar un pago. */
  go: 'border-go bg-go text-go-foreground enabled:hover:border-go-hover enabled:hover:bg-go-hover',
};
const sizes: Record<ButtonSize, string> = {
  md: 'min-h-control px-4 py-2 text-[0.9375rem]',
  lg: 'min-h-control-lg px-5 py-3 text-base',
};

export function buttonClass(variant: ButtonVariant = 'secondary', size: ButtonSize = 'md', extra = '') {
  return [base, variants[variant], sizes[size], extra].filter(Boolean).join(' ');
}

export type Tone = 'neutral' | 'primary' | 'info' | 'warning' | 'danger' | 'success' | 'attention';
export const toneClass: Record<Tone, string> = {
  neutral: 'bg-background text-muted',
  primary: 'bg-primary-soft text-foreground',
  info: 'bg-info-soft text-info',
  warning: 'bg-warning-soft text-warning',
  danger: 'bg-danger-soft text-danger',
  success: 'bg-success-soft text-success',
  /** Ámbar pleno: algo cambió y nadie lo ha abierto ("Nuevo"). */
  attention: 'bg-attention text-foreground',
};

/** Etiqueta pequeña en versalitas: cabeceras de columna y rótulos sobre un valor. */
export const labelClass = 'text-label uppercase text-muted';
/** Cifra de tablero: semicondensada y tabular. El tamaño se agrega aparte (text-figure, text-figure-lg). */
export const figureClass = 'font-num font-bold tabular-nums';

export const cardClass = 'rounded-2xl border border-border bg-surface';
export const fieldClass = 'min-h-control w-full rounded-lg border border-field bg-surface px-3 py-2 text-base placeholder:text-muted focus:border-foreground disabled:opacity-60';
