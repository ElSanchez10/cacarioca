import { describe, inject, it } from 'vitest';
import { cerrarMesa, crearMesa, empezar, jugar, problemasAlTerminar } from './mesa.js';

const NOMBRES = ['Ana', 'Beto', 'Caro', 'Dani', 'Eli', 'Fede'];

describe('partidas completas por red', () => {
  for (const cantidad of [2, 4, 6]) {
    it.concurrent(
      `una partida de ${cantidad} clientes juega todas las rondas y termina con un ganador`,
      { timeout: 90_000 },
      async ({ expect }) => {
        const mesa = await crearMesa(inject('url'), NOMBRES.slice(0, cantidad));
        try {
          await empezar(mesa);
          await jugar(mesa);

          expect(problemasAlTerminar(mesa)).toEqual([]);
          expect(mesa.acciones).toBeGreaterThan(0);
        } finally {
          cerrarMesa(mesa);
        }
      },
    );
  }
});
