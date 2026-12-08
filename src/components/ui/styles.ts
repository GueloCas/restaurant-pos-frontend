// Clases compartidas por las primitivas de UI. Replican el estilo actual de la app;
// la dirección visual nueva se define en la fase 6 cambiando estos valores y los tokens de index.css.
export type ButtonVariant = 'primary' | 'secondary' | 'soft' | 'danger' | 'ghost';
export type ButtonSize = 'md' | 'lg';

const base = 'inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50';
const variants: Record<ButtonVariant, string> = {
  primary: 'bg-primary text-white hover:bg-primary-hover',
  secondary: 'border border-border bg-surface text-foreground hover:border-primary hover:text-primary',
  soft: 'border border-border text-primary hover:bg-primary-soft',
  danger: 'border border-danger/40 text-danger hover:bg-danger-soft',
  ghost: 'text-primary hover:bg-primary-soft',
};
const sizes: Record<ButtonSize, string> = {
  md: 'min-h-11 px-4 py-2',
  lg: 'min-h-12 px-5 py-3 font-semibold',
};

export function buttonClass(variant: ButtonVariant = 'secondary', size: ButtonSize = 'md', extra = '') {
  return [base, variants[variant], sizes[size], extra].filter(Boolean).join(' ');
}

export type Tone = 'neutral' | 'primary' | 'info' | 'warning' | 'danger' | 'success';
export const toneClass: Record<Tone, string> = {
  neutral: 'bg-background text-muted',
  primary: 'bg-primary-soft text-primary',
  info: 'bg-info-soft text-info',
  warning: 'bg-warning-soft text-warning',
  danger: 'bg-danger-soft text-danger',
  success: 'bg-success-soft text-success',
};

export const cardClass = 'rounded-2xl border border-border bg-surface';
export const fieldClass = 'min-h-11 w-full rounded-xl border border-border bg-surface px-4 py-2 text-sm focus:border-primary disabled:opacity-60';
