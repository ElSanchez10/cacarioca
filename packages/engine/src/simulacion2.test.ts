import { describe, expect, it } from 'vitest';
import { simular, simularPartidas } from './simulacion.prueba.js';

describe('simulación de partidas completas', () => {
  it(
    '100 partidas de 2 jugadores juegan todas las rondas sin violar invariantes',
    { timeout: 120_000 },
    () => {
      simularPartidas(2, 100);
    },
  );
});

describe('reproducibilidad', () => {
  it('una partida con la misma semilla se repite igual', { timeout: 30_000 }, () => {
    expect(simular('repetible', 4)).toEqual(simular('repetible', 4));
  });
});
