import { describe, expect, it } from 'vitest';
import { cartas } from './cartas.prueba.js';
import { puntosDe, puntosDeMano } from './puntaje.js';

describe('puntaje', () => {
  it.each([
    ['2♠', 2],
    ['9♥', 9],
    ['10♦', 10],
    ['J♣', 10],
    ['Q♠', 10],
    ['K♥', 10],
    ['A♦', 20],
    ['🃏', 30],
  ])('%s vale %i', (texto, puntos) => {
    const [carta] = cartas(texto);
    expect(carta && puntosDe(carta)).toBe(puntos);
  });

  it('suma la mano', () => {
    expect(puntosDeMano(cartas('A♥ 🃏 7♠'))).toBe(57);
    expect(puntosDeMano([])).toBe(0);
  });
});
