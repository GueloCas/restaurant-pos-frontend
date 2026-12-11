/** Interruptor con el estado escrito al lado (nunca solo color). Encendido en tinta; apagado en rojo. */
export function Switch({ checked, label, onText = 'Disponible', offText = 'Agotado', busy = false, disabled = false, onChange }: {
  checked: boolean; label: string; onText?: string; offText?: string; busy?: boolean; disabled?: boolean; onChange: () => void;
}) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={onChange}
    className="flex min-h-control shrink-0 cursor-pointer items-center gap-3 rounded-lg disabled:cursor-wait disabled:opacity-60">
    <span className={`min-w-24 text-right text-label uppercase ${checked ? 'text-muted' : 'text-danger'}`}>{busy ? 'Guardando…' : checked ? onText : offText}</span>
    <span aria-hidden="true" className={`flex h-7 w-12 items-center rounded-full border px-0.5 ${checked ? 'justify-end border-primary bg-primary' : 'justify-start border-danger bg-danger-soft'}`}>
      <span className={`size-5 rounded-full ${checked ? 'bg-primary-foreground' : 'bg-danger'}`} />
    </span>
  </button>;
}
