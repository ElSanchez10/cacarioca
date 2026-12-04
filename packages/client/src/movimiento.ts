/** Si el sistema pide reducir el movimiento. */
export function reducirMovimiento(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Duración de una animación en ms; 0 si el sistema pide reducir el movimiento. */
export function duracion(ms: number): number {
  return reducirMovimiento() ? 0 : ms;
}
