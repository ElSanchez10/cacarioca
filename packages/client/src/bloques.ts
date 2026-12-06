import {
  formarEscala,
  formarTrio,
  type Carta,
  type Contrato,
  type GrupoBajada,
  formarLarga,
  type Punta,
  type TipoJuego,
  type TipoLarga,
} from '@cacarioca/shared';

/** Espacio del contrato donde el jugador arma un trío o una escala antes de bajarse. */
export interface Bloque {
  tipo: TipoJuego;
  /** En un bloque de escala de 13, si es sucia o real. */
  larga?: TipoLarga;
  cartaIds: string[];
  /** Punta del comodín si en la escala cabe en las dos. */
  punta?: Punta;
}

/** Un bloque vacío por cada trío y cada escala del contrato, primero los tríos. */
export function bloquesPara(contrato: Contrato): Bloque[] {
  if (contrato.larga) return [{ tipo: 'larga', larga: contrato.larga, cartaIds: [] }];
  return [
    ...Array.from({ length: contrato.trios }, (): Bloque => ({ tipo: 'trio', cartaIds: [] })),
    ...Array.from({ length: contrato.escalas }, (): Bloque => ({ tipo: 'escala', cartaIds: [] })),
  ];
}

/** Nombre del bloque, numerado entre los de su tipo: «Trío 1», «Escala 2». */
export function nombreBloque(bloques: readonly Bloque[], indice: number): string {
  const bloque = bloques[indice];
  if (!bloque) return '';
  if (bloque.tipo === 'larga') return `Escala ${bloque.larga ?? 'sucia'}`;
  const numero = bloques.slice(0, indice + 1).filter((b) => b.tipo === bloque.tipo).length;
  return `${bloque.tipo === 'trio' ? 'Trío' : 'Escala'} ${numero}`;
}

function cartasDe(bloque: Bloque, porId: ReadonlyMap<string, Carta>): Carta[] {
  return bloque.cartaIds.flatMap((id) => porId.get(id) ?? []);
}

/** Lo que forman las cartas según lo que pide el bloque; `null` si no lo forman. */
function combinacionDe(bloque: Bloque, cartas: readonly Carta[]) {
  if (bloque.tipo === 'trio') return formarTrio(cartas);
  if (bloque.tipo === 'larga') return formarLarga(cartas, bloque.larga ?? 'sucia');
  return formarEscala(cartas, bloque.punta);
}

type CartaNormal = Extract<Carta, { tipo: 'normal' }>;

/**
 * Escala a medio armar, de menor a mayor. Es circular: empieza después del salto más grande
 * entre números, así Q-K-A queda en ese orden. Un comodín va en el único hueco de una carta si lo
 * hay; si no, al final.
 */
function ordenarEscalaParcial(cartas: readonly Carta[], circular: boolean): Carta[] {
  const normales = cartas
    .filter((c): c is CartaNormal => c.tipo === 'normal')
    .sort((a, b) => a.numero - b.numero || a.palo.localeCompare(b.palo));
  const comodines = cartas.filter((c) => c.tipo === 'comodin');
  if (normales.length === 0) return [...comodines];

  let inicio = 0;
  if (circular) {
    let mayorSalto = -1;
    for (let i = 0; i < normales.length; i++) {
      const actual = normales[i]!.numero;
      const siguiente = normales[(i + 1) % normales.length]!.numero;
      const salto = (siguiente - actual + 13) % 13;
      if (salto > mayorSalto) {
        mayorSalto = salto;
        inicio = (i + 1) % normales.length;
      }
    }
  }
  const ordenadas: Carta[] = [...normales.slice(inicio), ...normales.slice(0, inicio)];

  const huecos = ordenadas.flatMap((carta, i) => {
    const siguiente = ordenadas[i + 1];
    if (!siguiente || carta.tipo !== 'normal' || siguiente.tipo !== 'normal') return [];
    return (siguiente.numero - carta.numero + 13) % 13 === 2 ? [i + 1] : [];
  });
  const [comodin, ...resto] = comodines;
  if (comodin && huecos.length === 1) {
    ordenadas.splice(huecos[0]!, 0, comodin);
    return [...ordenadas, ...resto];
  }
  return [...ordenadas, ...comodines];
}

/**
 * Cartas del bloque para mostrar: si forman lo que pide el bloque, en el orden de la
 * combinación (la escala de su inicio a su fin). Si no, las escalas se ordenan igual por número
 * y los tríos quedan como se pusieron.
 */
export function cartasDelBloque(bloque: Bloque, porId: ReadonlyMap<string, Carta>): Carta[] {
  const cartas = cartasDe(bloque, porId);
  const combinacion = combinacionDe(bloque, cartas);
  if (combinacion && combinacion.tipo === bloque.tipo) return [...combinacion.cartas];
  if (bloque.tipo === 'trio') return cartas;
  return ordenarEscalaParcial(cartas, bloque.tipo === 'escala');
}

/** Cartas que lleva cada bloque al bajarse. */
export const LARGO_BLOQUE: Record<TipoJuego, number> = { trio: 3, escala: 4, larga: 13 };

/** Si las cartas del bloque forman lo que pide, con el largo exacto, según el motor. */
export function bloqueListo(bloque: Bloque, porId: ReadonlyMap<string, Carta>): boolean {
  const cartas = cartasDe(bloque, porId);
  if (cartas.length !== bloque.cartaIds.length) return false;
  if (cartas.length !== LARGO_BLOQUE[bloque.tipo]) return false;
  return combinacionDe(bloque, cartas)?.tipo === bloque.tipo;
}

/** Grupos para la acción `bajarse`, en el orden de los bloques. */
export function gruposDe(bloques: readonly Bloque[]): GrupoBajada[] {
  return bloques.map(({ cartaIds, punta }) => (punta ? { cartaIds, punta } : { cartaIds }));
}

/**
 * Bloques llenos con la bajada que ofrece el motor: cada grupo va al primer bloque libre de
 * su tipo.
 */
export function llenarConBajada(
  contrato: Contrato,
  bajada: readonly GrupoBajada[],
  porId: ReadonlyMap<string, Carta>,
): Bloque[] {
  const bloques = bloquesPara(contrato);
  for (const grupo of bajada) {
    const cartas = grupo.cartaIds.flatMap((id) => porId.get(id) ?? []);
    const tipo: TipoJuego = contrato.larga ? 'larga' : formarTrio(cartas) ? 'trio' : 'escala';
    const libre = bloques.find((b) => b.tipo === tipo && b.cartaIds.length === 0);
    if (libre) libre.cartaIds = [...grupo.cartaIds];
  }
  return bloques;
}

/** Saca las cartas de todos los bloques y las pone al final del bloque indicado. */
export function poner(
  bloques: readonly Bloque[],
  indice: number,
  ids: readonly string[],
): Bloque[] {
  const quitar = new Set(ids);
  return bloques.map((b, i) => {
    const resto = b.cartaIds.filter((id) => !quitar.has(id));
    return { ...b, cartaIds: i === indice ? [...resto, ...ids] : resto };
  });
}

/** Devuelve a la mano todas las cartas del bloque indicado. */
export function vaciar(bloques: readonly Bloque[], indice: number): Bloque[] {
  return bloques.map((b, i) => {
    if (i !== indice) return b;
    const vacio: Bloque = { tipo: b.tipo, cartaIds: [] };
    if (b.larga) vacio.larga = b.larga;
    return vacio;
  });
}

/** Devuelve la carta a la mano. */
export function devolver(bloques: readonly Bloque[], cartaId: string): Bloque[] {
  return bloques.map((b) => ({ ...b, cartaIds: b.cartaIds.filter((id) => id !== cartaId) }));
}
