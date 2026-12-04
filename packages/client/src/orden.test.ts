import type { Carta } from '@cacarioca/shared';
import { describe, expect, it } from 'vitest';
import { ordenarMano } from './orden.js';

const mano: Carta[] = [
  { id: 'k', tipo: 'comodin' },
  { id: '7c', tipo: 'normal', palo: 'corazones', numero: 7 },
  { id: 'ap', tipo: 'normal', palo: 'picas', numero: 1 },
  { id: '7p', tipo: 'normal', palo: 'picas', numero: 7 },
  { id: '2c', tipo: 'normal', palo: 'corazones', numero: 2 },
];

describe('ordenarMano', () => {
  it('ordena por número y luego por palo, con los comodines al final', () => {
    expect(ordenarMano(mano, 'numero').map((c) => c.id)).toEqual(['ap', '2c', '7p', '7c', 'k']);
  });

  it('ordena por palo y luego por número', () => {
    expect(ordenarMano(mano, 'palo').map((c) => c.id)).toEqual(['ap', '7p', '2c', '7c', 'k']);
  });

  it('en orden de llegada no cambia nada', () => {
    expect(ordenarMano(mano, 'llegada')).toEqual(mano);
  });
});
