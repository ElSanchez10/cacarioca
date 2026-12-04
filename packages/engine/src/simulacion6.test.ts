import { describe, it } from 'vitest';
import { simularPartidas } from './simulacion.prueba.js';

describe('simulación de partidas completas', () => {
  it(
    '100 partidas de 6 jugadores juegan todas las rondas sin violar invariantes',
    { timeout: 120_000 },
    () => {
      simularPartidas(6, 100);
    },
  );
});
