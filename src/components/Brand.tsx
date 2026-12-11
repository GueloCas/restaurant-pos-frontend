export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary font-num text-xl font-bold text-primary-foreground">r.</span>
      <span className={compact ? 'sr-only' : 'text-lg font-bold tracking-tight text-foreground'}>restaurant<span className="font-medium text-muted"> / pos</span></span>
    </div>
  );
}
