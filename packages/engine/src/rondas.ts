import type { Contrato } from './tipos.js';

export const CARTAS_POR_JUGADOR = 12;

/** Contrato de cada ronda, de la 1 a la 7. */
export const CONTRATOS: readonly Contrato[] = [
  { trios: 2, escalas: 0 },
  { trios: 1, escalas: 1 },
  { trios: 0, escalas: 2 },
  { trios: 3, escalas: 0 },
  { trios: 2, escalas: 1 },
  { trios: 1, escalas: 2 },
  { trios: 0, escalas: 3 },
];

export const RONDAS = CONTRATOS.length;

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

/** Cartas mínimas que suma el contrato: 3 por trío y 4 por escala. */
export function cartasDelContrato(contrato: Contrato): number {
  return contrato.trios * 3 + contrato.escalas * 4;
}
