import {
  acomodosPosibles,
  puedeAcomodar,
  puedeBajarse,
  puedeBotar,
  puedeRobarMazo,
  puedeRobarPozo,
} from './aplicar.js';
import { buscarBajada } from './bajada.js';
import { contratoActual } from './rondas.js';
import type { Estado, Resultado, VistaPublica } from './tipos.js';

/** Lo que puede ver un jugador de la partida: su mano y solo la cantidad de cartas de los demás. */
export function vistaPara(estado: Estado, jugadorId: string): Resultado<VistaPublica> {
  const propio = estado.jugadores.find((j) => j.id === jugadorId);
  if (!propio) return { ok: false, error: 'JUGADOR_NO_EXISTE' };
  const enTurno = estado.jugadores[estado.turno];
  if (!enTurno) throw new Error('Estado de partida inconsistente');
  const contrato = contratoActual(estado);
  const bajarse = puedeBajarse(estado, jugadorId);

  return {
    ok: true,
    valor: {
      version: estado.version,
      fase: estado.fase,
      ronda: estado.ronda,
      contrato,
      contratos: estado.contratos,
      jugadorId,
      mano: propio.mano,
      jugadores: estado.jugadores.map((j) => ({
        id: j.id,
        nombre: j.nombre,
        cartas: j.mano.length,
        bajado: j.bajado,
        puntos: j.puntos,
        rondasGanadas: j.rondasGanadas,
      })),
      turnoDe: enTurno.id,
      pozo: estado.pozo.at(-1) ?? null,
      cartasMazo: estado.mazo.length,
      cartasPozo: estado.pozo.length,
      juegos: estado.juegos,
      paso: estado.paso,
      puedeRobarMazo: puedeRobarMazo(estado, jugadorId),
      puedeRobarPozo: puedeRobarPozo(estado, jugadorId),
      puedeBajarse: bajarse,
      puedeAcomodar: puedeAcomodar(estado, jugadorId),
      puedeBotar: puedeBotar(estado, jugadorId),
      acomodos: acomodosPosibles(estado, jugadorId),
      bajada: bajarse ? buscarBajada(propio.mano, contrato) : null,
      resultados: estado.resultados,
    },
  };
}
