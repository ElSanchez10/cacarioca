import { puedeRobarMazo } from './aplicar.js';
import { puntosDe } from './puntaje.js';
import type { Accion, Carta, Estado } from './tipos.js';

/** Carta que se bota por quien no juega a tiempo: la que más puntos vale, nunca un comodín si hay otra. */
export function cartaParaBotar(mano: readonly Carta[]): Carta | null {
  let elegida: Carta | null = null;
  for (const carta of mano) {
    if (elegida === null) {
      elegida = carta;
      continue;
    }
    const comodinElegido = elegida.tipo === 'comodin';
    const mejor =
      carta.tipo === 'normal' && (comodinElegido || puntosDe(carta) > puntosDe(elegida));
    if (mejor) elegida = carta;
  }
  return elegida;
}

/**
 * Acción que se aplica por quien debe actuar cuando no lo hace a tiempo; `null` si no hay
 * ninguna que aplicar. Entre rondas, reparte la siguiente; en un turno, roba del mazo (o del
 * pozo si el mazo no alcanza) y bota la carta que más puntos vale. Nunca se baja ni acomoda.
 */
export function accionAutomatica(estado: Estado): { jugadorId: string; accion: Accion } | null {
  if (estado.fase.tipo === 'terminada') return null;
  const jugador = estado.jugadores[estado.turno];
  if (!jugador) return null;
  if (estado.fase.tipo === 'ronda_terminada') {
    const siguiente = estado.jugadores[estado.ronda % estado.jugadores.length] ?? jugador;
    return { jugadorId: siguiente.id, accion: { tipo: 'siguiente_ronda' } };
  }
  if (estado.paso === 'robar') {
    const tipo = puedeRobarMazo(estado, jugador.id) ? 'robar_mazo' : 'robar_pozo';
    return { jugadorId: jugador.id, accion: { tipo } };
  }
  const carta = cartaParaBotar(jugador.mano);
  return carta ? { jugadorId: jugador.id, accion: { tipo: 'botar', cartaId: carta.id } } : null;
}
