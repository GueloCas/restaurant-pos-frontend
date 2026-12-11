export function staffSaveError(error: unknown): string {
  const message = typeof error === 'object' && error !== null && 'message' in error ? String(error.message) : '';
  if (message.includes('STAFF_CHANGED')) return 'Este empleado cambió. Cierra la ventana y actualiza el equipo antes de editar nuevamente.';
  if (message.includes('OWN_ADMIN_ROLE')) return 'Debes conservar tu acceso de administrador.';
  return 'No pudimos confirmar el cambio. Actualiza el equipo o reintenta el mismo guardado.';
}

/** Código que devuelve la función invite-employee (en el cuerpo de la respuesta o del error) a un mensaje para el usuario. */
export function inviteError(code: unknown): string {
  if (code === 'PROFILE_NOT_CONFIRMED') return 'Se envió el correo, pero no pudimos asignar el acceso al restaurante. Contacta al responsable de la configuración antes de volver a invitar.';
  if (code === 'FORBIDDEN') return 'Solo un administrador puede invitar empleados.';
  return 'No pudimos confirmar la invitación. Revisa si el correo ya tiene una cuenta o recibió la invitación antes de reintentar.';
}

/** Sin acentos y en minúsculas, para buscar por nombre. */
export const normalizeName = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('es');
