import { ALFABETO_CODIGO, LARGO_CODIGO } from '@cacarioca/shared';

const FUERA_DEL_ALFABETO = new RegExp(`[^${ALFABETO_CODIGO}]`, 'g');

/** Acepta el código con minúsculas o espacios, o el enlace de invitación completo. */
export function normalizarCodigo(texto: string): string {
  const delEnlace = /[?&]sala=([^&#\s]+)/i.exec(texto)?.[1] ?? texto;
  return delEnlace.toUpperCase().replace(FUERA_DEL_ALFABETO, '').slice(0, LARGO_CODIGO);
}

export function codigoCompleto(codigo: string): boolean {
  return codigo.length === LARGO_CODIGO;
}

export function enlaceInvitacion(codigo: string, ubicacion: Location = location): string {
  return `${ubicacion.origin}${ubicacion.pathname}?sala=${codigo}`;
}

/** Código de `?sala=` en la URL actual, o `''` si no hay uno válido. */
export function codigoDeInvitacion(ubicacion: Location = location): string {
  const codigo = normalizarCodigo(new URLSearchParams(ubicacion.search).get('sala') ?? '');
  return codigoCompleto(codigo) ? codigo : '';
}

/** Quita `?sala=` para que recargar después de salir no vuelva a la invitación. */
export function quitarInvitacion(): void {
  if (location.search) history.replaceState(null, '', location.pathname);
}
