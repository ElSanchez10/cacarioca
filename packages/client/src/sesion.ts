const CLAVE = 'cacarioca:sesion';

export interface Sesion {
  codigo: string;
  token: string;
  nombre: string;
}

function esSesion(valor: unknown): valor is Sesion {
  if (typeof valor !== 'object' || valor === null) return false;
  const { codigo, token, nombre } = valor as Record<string, unknown>;
  return typeof codigo === 'string' && typeof token === 'string' && typeof nombre === 'string';
}

/** Sin `sessionStorage` disponible o con datos inválidos, no hay sesión. */
export function leerSesion(): Sesion | null {
  try {
    const valor: unknown = JSON.parse(sessionStorage.getItem(CLAVE) ?? 'null');
    return esSesion(valor) ? valor : null;
  } catch {
    return null;
  }
}

export function guardarSesion(sesion: Sesion): void {
  try {
    sessionStorage.setItem(CLAVE, JSON.stringify(sesion));
  } catch {
    // Sin almacenamiento, la sesión solo dura mientras la página siga abierta.
  }
}

export function borrarSesion(): void {
  try {
    sessionStorage.removeItem(CLAVE);
  } catch {
    // Sin almacenamiento no hay nada que borrar.
  }
}
