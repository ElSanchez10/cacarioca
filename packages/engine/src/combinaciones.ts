import type {
  Acomodo,
  Carta,
  Combinacion,
  Juego,
  Numero,
  Palo,
  Punta,
  TipoLarga,
} from './tipos.js';

export const MIN_TRIO = 3;
export const MIN_ESCALA = 4;
export const MAX_ESCALA = 13;

type CartaNormal = Extract<Carta, { tipo: 'normal' }>;

/** Número que queda `pasos` posiciones después de `numero`, dando la vuelta de la K al As. */
export function avanzar(numero: Numero, pasos: number): Numero {
  return (((((numero - 1 + pasos) % 13) + 13) % 13) + 1) as Numero;
}

/** Número de cada carta de la combinación, en el mismo orden; el comodín toma el de su posición. */
export function numerosDe(combinacion: Combinacion): Numero[] {
  if (combinacion.tipo === 'trio') return combinacion.cartas.map(() => combinacion.numero);
  if (combinacion.tipo === 'larga') return combinacion.cartas.map((_, i) => (i + 1) as Numero);
  return combinacion.cartas.map((_, i) => avanzar(combinacion.inicio, i));
}

/**
 * Escala de las 13 cartas, del As a la K, sin repetir número. La real es de un solo palo y sin
 * comodines; en la sucia los palos se mezclan y los comodines ocupan los números que faltan.
 * Devuelve las cartas en orden.
 */
export function formarLarga(cartas: readonly Carta[], larga: TipoLarga): Combinacion | null {
  if (cartas.length !== MAX_ESCALA) return null;
  const { normales, comodines } = separar(cartas);
  const porNumero = new Map<Numero, CartaNormal>(normales.map((c) => [c.numero, c]));
  if (porNumero.size !== normales.length) return null;
  if (larga === 'real') {
    const palo = normales[0]?.palo;
    if (comodines.length > 0 || normales.some((c) => c.palo !== palo)) return null;
  }
  const libres = [...comodines];
  const ordenadas: Carta[] = [];
  for (let n = 1; n <= MAX_ESCALA; n++) {
    const carta = porNumero.get(n as Numero) ?? libres.shift();
    if (!carta) return null;
    ordenadas.push(carta);
  }
  return { tipo: 'larga', larga, cartas: ordenadas };
}

function separar(cartas: readonly Carta[]): { normales: CartaNormal[]; comodines: Carta[] } {
  const normales: CartaNormal[] = [];
  const comodines: Carta[] = [];
  for (const carta of cartas) {
    if (carta.tipo === 'normal') normales.push(carta);
    else comodines.push(carta);
  }
  return { normales, comodines };
}

/** Trío: 3 o más cartas del mismo número, de cualquier palo, con un comodín como máximo. */
export function formarTrio(cartas: readonly Carta[]): Combinacion | null {
  if (cartas.length < MIN_TRIO) return null;
  const { normales, comodines } = separar(cartas);
  const numero = normales[0]?.numero;
  if (numero === undefined || comodines.length > 1) return null;
  if (normales.some((c) => c.numero !== numero)) return null;
  return { tipo: 'trio', numero, cartas: [...normales, ...comodines] };
}

/**
 * Escala: de 4 a 13 cartas seguidas del mismo palo, sin repetir número, con un comodín como máximo.
 * Prueba cada número de inicio. Si el comodín puede ir en cualquiera de las dos puntas, `punta`
 * elige cuál ocupa; por defecto, la de arriba.
 */
export function formarEscala(
  cartas: readonly Carta[],
  punta: Punta = 'arriba',
): Combinacion | null {
  const largo = cartas.length;
  if (largo < MIN_ESCALA || largo > MAX_ESCALA) return null;
  const { normales, comodines } = separar(cartas);
  const comodin = comodines[0];
  const palo: Palo | undefined = normales[0]?.palo;
  if (palo === undefined || comodines.length > 1) return null;
  if (normales.some((c) => c.palo !== palo)) return null;
  const porNumero = new Map<Numero, CartaNormal>(normales.map((c) => [c.numero, c]));
  if (porNumero.size !== normales.length) return null;

  const candidatas: { inicio: Numero; cartas: Carta[]; posicionComodin: number }[] = [];
  for (let n = 1; n <= 13; n++) {
    const inicio = n as Numero;
    const ordenadas: Carta[] = [];
    let posicionComodin = -1;
    for (let i = 0; i < largo; i++) {
      const carta = porNumero.get(avanzar(inicio, i));
      if (carta) {
        ordenadas.push(carta);
      } else if (comodin && posicionComodin === -1) {
        ordenadas.push(comodin);
        posicionComodin = i;
      } else {
        break;
      }
    }
    if (ordenadas.length === largo) candidatas.push({ inicio, cartas: ordenadas, posicionComodin });
  }

  const preferida = punta === 'abajo' ? 0 : largo - 1;
  const elegida = candidatas.find((c) => c.posicionComodin === preferida) ?? candidatas[0];
  if (!elegida) return null;
  return { tipo: 'escala', palo, inicio: elegida.inicio, cartas: elegida.cartas };
}

/** Trío o escala que forman las cartas, o `null` si no forman ninguno. */
export function formarCombinacion(cartas: readonly Carta[], punta?: Punta): Combinacion | null {
  return formarTrio(cartas) ?? formarEscala(cartas, punta);
}

function tieneComodin(combinacion: Combinacion): boolean {
  return combinacion.cartas.some((c) => c.tipo === 'comodin');
}

/**
 * Agrega una carta a la combinación: en un trío, una de su número; en una escala, la que sigue
 * por la punta indicada, hasta 13 cartas. El comodín entra solo si aún no hay uno. Devuelve
 * `null` si no cabe.
 */
export function extender<T extends Combinacion>(
  combinacion: T,
  carta: Carta,
  punta: Punta = 'arriba',
): T | null {
  if (combinacion.tipo === 'larga') return null;
  if (carta.tipo === 'comodin' && tieneComodin(combinacion)) return null;

  if (combinacion.tipo === 'trio') {
    if (carta.tipo === 'normal' && carta.numero !== combinacion.numero) return null;
    return { ...combinacion, cartas: [...combinacion.cartas, carta] };
  }

  const largo = combinacion.cartas.length;
  if (largo >= MAX_ESCALA) return null;
  const numero =
    punta === 'abajo' ? avanzar(combinacion.inicio, -1) : avanzar(combinacion.inicio, largo);
  if (carta.tipo === 'normal' && (carta.palo !== combinacion.palo || carta.numero !== numero)) {
    return null;
  }
  return punta === 'abajo'
    ? { ...combinacion, inicio: numero, cartas: [carta, ...combinacion.cartas] }
    : { ...combinacion, cartas: [...combinacion.cartas, carta] };
}

/** Todos los juegos y puntas donde cabe cada carta. */
export function dondeCaben(juegos: readonly Juego[], cartas: readonly Carta[]): Acomodo[] {
  const acomodos: Acomodo[] = [];
  for (const carta of cartas) {
    for (const juego of juegos) {
      if (juego.tipo === 'trio') {
        if (extender(juego, carta))
          acomodos.push({ cartaId: carta.id, juegoId: juego.id, punta: null });
        continue;
      }
      for (const punta of ['abajo', 'arriba'] as const) {
        if (extender(juego, carta, punta)) {
          acomodos.push({ cartaId: carta.id, juegoId: juego.id, punta });
        }
      }
    }
  }
  return acomodos;
}
