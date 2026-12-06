import {
  avanzar,
  formarCombinacion,
  formarEscala,
  formarLarga,
  MAX_ESCALA,
  MIN_ESCALA,
  MIN_TRIO,
} from './combinaciones.js';
import type { Carta, Combinacion, Contrato, GrupoBajada, Numero, Palo } from './tipos.js';
import { PALOS } from './mazo.js';

/** Combinación mínima buscada: qué cartas pide y si una la cubre el comodín. */
type Molde =
  | { readonly tipo: 'trio'; readonly numero: Numero; readonly comodin: boolean }
  | {
      readonly tipo: 'escala';
      readonly palo: Palo;
      readonly inicio: Numero;
      /** Posición del comodín, o -1 sin comodín. */
      readonly hueco: number;
    };

type CartaNormal = Extract<Carta, { tipo: 'normal' }>;

function moldes(mano: readonly Carta[], hayComodin: boolean): { trios: Molde[]; escalas: Molde[] } {
  const normales = mano.filter((c): c is CartaNormal => c.tipo === 'normal');
  const trios: Molde[] = [];
  const escalas: Molde[] = [];
  for (let n = 1; n <= 13; n++) {
    const numero = n as Numero;
    const cantidad = normales.filter((c) => c.numero === numero).length;
    if (cantidad >= MIN_TRIO) trios.push({ tipo: 'trio', numero, comodin: false });
    if (hayComodin && cantidad >= MIN_TRIO - 1) trios.push({ tipo: 'trio', numero, comodin: true });
  }
  for (const palo of PALOS) {
    const numeros = new Set(normales.filter((c) => c.palo === palo).map((c) => c.numero));
    for (let n = 1; n <= 13; n++) {
      const inicio = n as Numero;
      const faltan = Array.from({ length: MIN_ESCALA }, (_, i) => i).filter(
        (i) => !numeros.has(avanzar(inicio, i)),
      );
      if (faltan.length === 0) escalas.push({ tipo: 'escala', palo, inicio, hueco: -1 });
      const [hueco] = faltan;
      if (hayComodin && faltan.length === 1 && hueco !== undefined) {
        escalas.push({ tipo: 'escala', palo, inicio, hueco });
      }
    }
  }
  // Primero las que no gastan comodín.
  const sinComodinPrimero = (a: Molde, b: Molde) => Number(usaComodin(a)) - Number(usaComodin(b));
  return { trios: trios.sort(sinComodinPrimero), escalas: escalas.sort(sinComodinPrimero) };
}

function usaComodin(molde: Molde): boolean {
  return molde.tipo === 'trio' ? molde.comodin : molde.hueco !== -1;
}

/** Toma de `libres` las cartas del molde; `null` si no alcanzan. */
function tomar(molde: Molde, libres: Carta[]): Carta[] | null {
  const elegidas: Carta[] = [];
  const quitar = (encontrar: (c: Carta) => boolean): boolean => {
    const indice = libres.findIndex(encontrar);
    if (indice === -1) return false;
    elegidas.push(...libres.splice(indice, 1));
    return true;
  };
  if (molde.tipo === 'trio') {
    const normales = molde.comodin ? MIN_TRIO - 1 : MIN_TRIO;
    for (let i = 0; i < normales; i++) {
      if (!quitar((c) => c.tipo === 'normal' && c.numero === molde.numero)) return null;
    }
    if (molde.comodin && !quitar((c) => c.tipo === 'comodin')) return null;
    return elegidas;
  }
  for (let i = 0; i < MIN_ESCALA; i++) {
    const numero = avanzar(molde.inicio, i);
    const encontrada =
      i === molde.hueco
        ? quitar((c) => c.tipo === 'comodin')
        : quitar((c) => c.tipo === 'normal' && c.palo === molde.palo && c.numero === numero);
    if (!encontrada) return null;
  }
  return elegidas;
}

/** Una carta de cada número del As a la K; en la real, todas de un mismo palo y sin comodines. */
function buscarLarga(mano: readonly Carta[], real: boolean): Carta[] | null {
  const normales = mano.filter((c): c is CartaNormal => c.tipo === 'normal');
  const comodines = mano.filter((c) => c.tipo === 'comodin');
  const palos: (Palo | null)[] = real ? [...PALOS] : [null];
  for (const palo of palos) {
    const elegidas: Carta[] = [];
    const libres = real ? [] : [...comodines];
    for (let n = 1; n <= MAX_ESCALA; n++) {
      const carta =
        normales.find((c) => c.numero === n && (palo === null || c.palo === palo)) ??
        libres.shift();
      if (!carta) break;
      elegidas.push(carta);
    }
    if (elegidas.length === MAX_ESCALA) return elegidas;
  }
  return null;
}

/**
 * Busca en la mano una forma de bajar el contrato con combinaciones mínimas (tríos de 3 y
 * escalas de 4), sin repetir cartas. Devuelve los grupos listos para la acción `bajarse`, o
 * `null` si la mano no alcanza.
 */
export function buscarBajada(mano: readonly Carta[], contrato: Contrato): GrupoBajada[] | null {
  if (contrato.larga) {
    const larga = buscarLarga(mano, contrato.larga === 'real');
    return larga && [{ cartaIds: larga.map((c) => c.id) }];
  }
  const { trios, escalas } = moldes(
    mano,
    mano.some((c) => c.tipo === 'comodin'),
  );
  const pedidos: ('trio' | 'escala')[] = [
    ...Array<'escala'>(contrato.escalas).fill('escala'),
    ...Array<'trio'>(contrato.trios).fill('trio'),
  ];

  const buscar = (paso: number, desde: number, libres: Carta[]): Carta[][] | null => {
    const pedido = pedidos[paso];
    if (pedido === undefined) return [];
    const opciones = pedido === 'trio' ? trios : escalas;
    // Entre pedidos del mismo tipo no se prueban permutaciones del mismo conjunto.
    const inicio = paso > 0 && pedidos[paso - 1] === pedido ? desde : 0;
    for (let i = inicio; i < opciones.length; i++) {
      const molde = opciones[i];
      if (!molde) continue;
      const restantes = [...libres];
      const grupo = tomar(molde, restantes);
      if (!grupo) continue;
      const resto = buscar(paso + 1, i, restantes);
      if (resto) return [grupo, ...resto];
    }
    return null;
  };

  const grupos = buscar(0, 0, [...mano]);
  return grupos && grupos.map((cartas) => ({ cartaIds: cartas.map((c) => c.id) }));
}

export type ResultadoBajada =
  | { readonly ok: true; readonly combinaciones: readonly Combinacion[] }
  | { readonly ok: false; readonly error: 'CARTA_NO_ESTA_EN_MANO' }
  /** `grupo` es la posición del primer grupo que no forma un trío ni una escala. */
  | { readonly ok: false; readonly error: 'COMBINACION_INVALIDA'; readonly grupo: number }
  /** Cuántos tríos y escalas forman los grupos, que no son los que pide el contrato. */
  | {
      readonly ok: false;
      readonly error: 'CONTRATO_INCOMPLETO';
      readonly trios: number;
      readonly escalas: number;
    };

/** Toma de la mano las cartas indicadas, en ese orden; `null` si falta alguna o se repite. */
function tomarDeMano(mano: readonly Carta[], ids: readonly string[]): Carta[] | null {
  if (new Set(ids).size !== ids.length) return null;
  const cartas: Carta[] = [];
  for (const id of ids) {
    const carta = mano.find((c) => c.id === id);
    if (!carta) return null;
    cartas.push(carta);
  }
  return cartas;
}

/** Al bajarse, el trío lleva exactamente 3 cartas y la escala exactamente 4. */
function largoDeBajada(combinacion: Combinacion): boolean {
  const largo = combinacion.tipo === 'trio' ? MIN_TRIO : MIN_ESCALA;
  return combinacion.cartas.length === largo;
}

/**
 * Comprueba que los grupos usen cartas de la mano sin repetirlas, que cada uno sea un trío de 3
 * o una escala de 4 y que juntos cumplan exactamente el contrato. Devuelve las combinaciones en el
 * orden de los grupos.
 */
export function validarBajada(
  mano: readonly Carta[],
  grupos: readonly GrupoBajada[],
  contrato: Contrato,
): ResultadoBajada {
  if (
    !tomarDeMano(
      mano,
      grupos.flatMap((g) => g.cartaIds),
    )
  ) {
    return { ok: false, error: 'CARTA_NO_ESTA_EN_MANO' };
  }
  const combinaciones: Combinacion[] = [];
  const { larga } = contrato;
  if (larga) {
    const [grupo, ...otros] = grupos;
    if (!grupo || otros.length > 0) {
      return { ok: false, error: 'CONTRATO_INCOMPLETO', trios: 0, escalas: grupos.length };
    }
    const combinacion = formarLarga(tomarDeMano(mano, grupo.cartaIds) ?? [], larga);
    if (!combinacion) return { ok: false, error: 'COMBINACION_INVALIDA', grupo: 0 };
    return { ok: true, combinaciones: [combinacion] };
  }
  for (const [grupo, { cartaIds, punta }] of grupos.entries()) {
    const combinacion = formarCombinacion(tomarDeMano(mano, cartaIds) ?? [], punta);
    if (!combinacion || !largoDeBajada(combinacion))
      return { ok: false, error: 'COMBINACION_INVALIDA', grupo };
    combinaciones.push(combinacion);
  }
  const trios = combinaciones.filter((c) => c.tipo === 'trio').length;
  const escalas = combinaciones.length - trios;
  if (trios !== contrato.trios || escalas !== contrato.escalas) {
    return { ok: false, error: 'CONTRATO_INCOMPLETO', trios, escalas };
  }
  return { ok: true, combinaciones };
}

/** Si las cartas forman una escala en la que el comodín puede ir en cualquiera de las dos puntas. */
export function comodinEnPunta(cartas: readonly Carta[]): boolean {
  const abajo = formarEscala(cartas, 'abajo');
  const arriba = formarEscala(cartas, 'arriba');
  return abajo !== null && arriba !== null && abajo.tipo === 'escala' && arriba.tipo === 'escala'
    ? abajo.inicio !== arriba.inicio
    : false;
}
