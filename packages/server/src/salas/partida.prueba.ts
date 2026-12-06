import { type Carta, type Estado } from '@cacarioca/engine';

const CINCO: Carta = { id: 'picas-5-1', tipo: 'normal', palo: 'picas', numero: 5 };

/**
 * Deja la partida a un paso de terminar: en la última ronda, `ganadorId` ya bajado, con el turno, ya
 * robó y le queda una sola carta por botar; los demás llevan 100 puntos. Devuelve la acción
 * que la termina.
 */
export function aUnPasoDelFinal(partida: Estado, ganadorId: string) {
  const estado: Estado = {
    ...partida,
    ronda: partida.contratos.length,
    paso: 'jugar',
    turno: partida.jugadores.findIndex((j) => j.id === ganadorId),
    jugadores: partida.jugadores.map((j) =>
      j.id === ganadorId
        ? { ...j, mano: [CINCO], bajado: true, turnos: 3 }
        : { ...j, puntos: 100, mano: j.mano.filter((c) => c.id !== CINCO.id) },
    ),
    mazo: partida.mazo.filter((c) => c.id !== CINCO.id),
    pozo: partida.pozo.filter((c) => c.id !== CINCO.id),
  };
  return { estado, accion: { tipo: 'botar', cartaId: CINCO.id } as const };
}

/** Igual que `aUnPasoDelFinal`, pero en la ronda 1: botar cierra la ronda sin terminar la partida. */
export function aUnPasoDeCerrarRonda(partida: Estado, ganadorId: string) {
  const { estado, accion } = aUnPasoDelFinal(partida, ganadorId);
  return { estado: { ...estado, ronda: 1 }, accion };
}
