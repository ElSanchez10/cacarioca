import type { Accion } from '@cacarioca/engine';
import { describe, expect, expectTypeOf, it } from 'vitest';
import type { z } from 'zod';
import { esquemaAccion } from './accion.js';

describe('esquema de acción', () => {
  it('tiene el mismo tipo que las acciones del motor', () => {
    expectTypeOf<z.infer<typeof esquemaAccion>>().toEqualTypeOf<Accion>();
  });

  it('acepta cada tipo de acción', () => {
    const acciones: Accion[] = [
      { tipo: 'robar_mazo' },
      { tipo: 'robar_pozo' },
      { tipo: 'bajarse', grupos: [{ cartaIds: ['a', 'b', 'c'] }] },
      { tipo: 'bajarse', grupos: [{ cartaIds: ['a', 'b', 'c', 'd'], punta: 'abajo' }] },
      { tipo: 'acomodar', cartaId: 'picas-7-1', juegoId: '1-1' },
      { tipo: 'acomodar', cartaId: 'comodin-1', juegoId: '1-2', punta: 'arriba' },
      { tipo: 'botar', cartaId: 'picas-7-1' },
      { tipo: 'siguiente_ronda' },
    ];

    for (const accion of acciones) expect(esquemaAccion.parse(accion)).toEqual(accion);
  });

  it('rechaza tipos desconocidos, puntas inválidas y datos faltantes', () => {
    const invalidas: unknown[] = [
      { tipo: 'trampa' },
      { tipo: 'botar' },
      { tipo: 'botar', cartaId: '' },
      { tipo: 'botar', cartaId: 'x'.repeat(65) },
      { tipo: 'acomodar', cartaId: 'x' },
      { tipo: 'acomodar', cartaId: 'x', juegoId: 'y', punta: 'medio' },
      { tipo: 'acomodar', cartaId: 'x', juegoId: 'y', punta: undefined },
      { tipo: 'bajarse' },
      { tipo: 'bajarse', grupos: [] },
      { tipo: 'bajarse', grupos: [{ cartaIds: [] }] },
      { tipo: 'bajarse', grupos: Array.from({ length: 4 }, () => ({ cartaIds: ['a'] })) },
      { tipo: 'bajarse', grupos: [{ cartaIds: Array.from({ length: 14 }, (_, i) => `c${i}`) }] },
      'robar_mazo',
      null,
    ];

    for (const accion of invalidas) {
      expect(esquemaAccion.safeParse(accion).success, JSON.stringify(accion)).toBe(false);
    }
  });

  it('descarta propiedades que no son de la acción', () => {
    expect(esquemaAccion.parse({ tipo: 'robar_mazo', cartas: 5 })).toEqual({ tipo: 'robar_mazo' });
  });
});
