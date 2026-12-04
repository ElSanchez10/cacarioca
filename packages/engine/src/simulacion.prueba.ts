import fc from 'fast-check';
import { expect } from 'vitest';
import { aplicar } from './aplicar.js';
import { problemasDelEstado, problemasDeVista } from './invariantes.prueba.js';
import { decidir } from './jugador.prueba.js';
import { iniciarPartida } from './partida.js';
import { RONDAS } from './rondas.js';
import type { Estado } from './tipos.js';
import { vistaPara } from './vista.js';

const TOPE_DE_ACCIONES = 20_000;

/**
 * Juega una partida completa con el jugador automático de prueba y comprueba los invariantes
 * tras cada acción. Devuelve los problemas encontrados, la cantidad de acciones y el estado final.
 */
export function simular(semilla: string, jugadores: number) {
  const inicial = iniciarPartida({
    jugadores: Array.from({ length: jugadores }, (_, i) => ({ id: `j${i}`, nombre: `J${i}` })),
    semilla,
  });
  if (!inicial.ok) return { problemas: [inicial.error], acciones: 0, estado: null };
  let estado: Estado = inicial.valor;
  let acciones = 0;

  while (estado.fase.tipo !== 'terminada' && acciones < TOPE_DE_ACCIONES) {
    const jugadorId = estado.jugadores[estado.turno]?.id ?? '';
    const vista = vistaPara(estado, jugadorId);
    const accion = vista.ok ? decidir(vista.valor) : null;
    if (!accion) return { problemas: [`${jugadorId} no puede actuar`], acciones, estado };
    const resultado = aplicar(estado, jugadorId, accion);
    if (!resultado.ok) {
      return { problemas: [`${jugadorId} ${accion.tipo}: ${resultado.error}`], acciones, estado };
    }
    const despues = resultado.valor.estado;
    acciones++;
    const problemas = [
      ...(despues.version === estado.version + 1 ? [] : ['la versión no aumentó en 1']),
      ...problemasDelEstado(despues),
      ...despues.jugadores.flatMap((j) => {
        const vistaJugador = vistaPara(despues, j.id);
        return vistaJugador.ok
          ? problemasDeVista(despues, vistaJugador.valor)
          : [vistaJugador.error];
      }),
    ];
    estado = despues;
    if (problemas.length > 0) return { problemas, acciones, estado };
  }
  return { problemas: [], acciones, estado };
}

/**
 * Simula partidas con semillas al azar de fast-check; ante un fallo, fast-check informa la
 * semilla reducida que lo reproduce.
 */
export function simularPartidas(jugadores: number, partidas: number): void {
  fc.assert(
    fc.property(fc.string(), (semilla) => {
      const partida = simular(semilla, jugadores);
      expect(partida.problemas).toEqual([]);
      expect(partida.estado?.fase.tipo).toBe('terminada');
      expect(partida.estado?.resultados).toHaveLength(RONDAS);
    }),
    { numRuns: partidas },
  );
}
