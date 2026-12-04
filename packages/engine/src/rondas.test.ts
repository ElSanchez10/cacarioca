import { describe, expect, it } from 'vitest';
import { CONTRATOS, RONDAS, cartasDelContrato, contratoDe } from './rondas.js';

describe('contratos', () => {
  it('hay 9 rondas en orden', () => {
    expect(RONDAS).toBe(9);
    expect(CONTRATOS).toEqual([
      { trios: 2, escalas: 0 },
      { trios: 1, escalas: 1 },
      { trios: 0, escalas: 2 },
      { trios: 3, escalas: 0 },
      { trios: 2, escalas: 1 },
      { trios: 1, escalas: 2 },
      { trios: 0, escalas: 3 },
      { trios: 0, escalas: 0, larga: 'sucia' },
      { trios: 0, escalas: 0, larga: 'real' },
    ]);
  });

  it('la ronda 7 pide 3 escalas, 12 cartas', () => {
    const contrato = contratoDe(7);
    expect(contrato).toEqual({ trios: 0, escalas: 3 });
    expect(cartasDelContrato(contrato)).toBe(12);
  });

  it('suma las cartas de cada ronda', () => {
    expect(CONTRATOS.map(cartasDelContrato)).toEqual([6, 7, 8, 9, 10, 11, 12, 13, 13]);
  });

  it.each([0, 10])('rechaza la ronda %i', (ronda) => {
    expect(() => contratoDe(ronda)).toThrow();
  });
});
