import type { VistaSala } from '@cacarioca/shared';
import { describe, expect, inject, it } from 'vitest';
import {
  cerrarMesa,
  crearMesa,
  empezar,
  jugar,
  problemasAlTerminar,
  vistaDesde,
  type JugadorDePrueba,
} from './mesa.js';

/** Espera el primer estado de la sala que cumpla la condición. */
function estadoDonde(
  jugador: JugadorDePrueba,
  cumple: (vista: VistaSala) => boolean,
): Promise<VistaSala> {
  return new Promise((resolve) => {
    const revisar = (vista: VistaSala) => {
      if (!cumple(vista)) return;
      jugador.cliente.off('sala:estado', revisar);
      resolve(vista);
    };
    jugador.cliente.on('sala:estado', revisar);
  });
}

describe('revancha por red', () => {
  it(
    'al terminar la partida la sala vuelve a la espera y la revancha empieza por quien sigue al ganador',
    { timeout: 90_000 },
    async () => {
      const mesa = await crearMesa(inject('url'), ['Ana', 'Beto', 'Caro']);
      try {
        const espera = estadoDonde(mesa.jugadores[0]!, (v) => !v.enPartida && !!v.revancha);
        await empezar(mesa);
        await jugar(mesa);
        expect(problemasAlTerminar(mesa)).toEqual([]);
        expect((await espera).revancha).toEqual([]);

        const final = mesa.jugadores[0]!.vista!;
        const ganadorId = final.fase.tipo === 'terminada' ? final.fase.ganadorId : '';
        const orden = final.jugadores.map((j) => j.id);
        const siguienteAlGanador = orden[(orden.indexOf(ganadorId) + 1) % orden.length];
        const nuevas = mesa.jugadores.map((jugador) => {
          jugador.vista = undefined;
          return vistaDesde(jugador, 0);
        });
        for (const { cliente } of mesa.jugadores) {
          expect(await cliente.emitWithAck('sala:revancha')).toEqual({ ok: true });
        }

        const [nueva] = await Promise.all(nuevas);
        expect(nueva).toMatchObject({ version: 0, ronda: 1, resultados: [] });
        expect(nueva!.turnoDe).toBe(siguienteAlGanador);
        expect(nueva!.jugadores.every((j) => j.puntos === 0)).toBe(true);
      } finally {
        cerrarMesa(mesa);
      }
    },
  );
});
