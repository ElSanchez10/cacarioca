import type { Contrato, Estado } from './tipos.js';

export const CARTAS_POR_JUGADOR = 12;

/** Contrato de cada ronda, de la 1 a la 9; la 8 y la 9 piden escala sucia y escala real. */
export const CONTRATOS: readonly Contrato[] = [
  { trios: 2, escalas: 0 },
  { trios: 1, escalas: 1 },
  { trios: 0, escalas: 2 },
  { trios: 3, escalas: 0 },
  { trios: 2, escalas: 1 },
  { trios: 1, escalas: 2 },
  { trios: 0, escalas: 3 },
  { trios: 0, escalas: 0, larga: 'sucia' },
  { trios: 0, escalas: 0, larga: 'real' },
];

export const RONDAS = CONTRATOS.length;

/** Rondas de una partida: todas o, sin la de tres escalas, las otras ocho en el mismo orden. */
export function contratosDePartida(tresEscalas = true): readonly Contrato[] {
  if (tresEscalas) return CONTRATOS;
  return CONTRATOS.filter((c) => c.larga !== undefined || c.trios > 0 || c.escalas < 3);
}

/**
 * Veces que se puede rebarajar el pozo en una ronda. Si el mazo se acaba otra vez, la ronda se
 * cierra sin ganador, porque puede quedar trabada sin que nadie logre salir.
 */
export const REBARAJADAS_MAXIMAS = 2;

export function contratoDe(ronda: number): Contrato {
  const contrato = CONTRATOS[ronda - 1];
  if (!contrato) throw new Error(`No existe la ronda ${ronda}`);
  return contrato;
}

/** Contrato de la ronda en curso de la partida. */
export function contratoActual(estado: Pick<Estado, 'ronda' | 'contratos'>): Contrato {
  const contrato = estado.contratos[estado.ronda - 1];
  if (!contrato) throw new Error(`No existe la ronda ${estado.ronda}`);
  return contrato;
}

/** Cartas mínimas que suma el contrato: 3 por trío, 4 por escala y 13 por escala larga. */
export function cartasDelContrato(contrato: Contrato): number {
  if (contrato.larga) return 13;
  return contrato.trios * 3 + contrato.escalas * 4;
}
