import { validarBajada } from './bajada.js';
import { dondeCaben, extender } from './combinaciones.js';
import { repartirRonda } from './partida.js';
import { ganadorDePartida, puntosDeMano } from './puntaje.js';
import { barajar } from './rng.js';
import { REBARAJADAS_MAXIMAS, contratoActual } from './rondas.js';
import type {
  Accion,
  Carta,
  CodigoError,
  Estado,
  Evento,
  GrupoBajada,
  Juego,
  Jugador,
  Punta,
  Resultado,
  ResultadoAccion,
  ResultadoRonda,
} from './tipos.js';

type AccionDeTurno = Exclude<Accion, { tipo: 'siguiente_ronda' }>;

function rechazar(codigo: CodigoError): Resultado<never> {
  return { ok: false, error: codigo };
}

function aceptar(estado: Estado, eventos: readonly Evento[]): Resultado<ResultadoAccion> {
  return { ok: true, valor: { estado: { ...estado, version: estado.version + 1 }, eventos } };
}

function reemplazar(jugadores: readonly Jugador[], indice: number, jugador: Jugador): Jugador[] {
  return jugadores.map((j, i) => (i === indice ? jugador : j));
}

function jugadorEnTurno(estado: Estado): Jugador {
  const jugador = estado.jugadores[estado.turno];
  if (!jugador) throw new Error('Estado de partida inconsistente');
  return jugador;
}

/**
 * Quien tiene el turno lo termina y lo toma el siguiente, que empieza robando. Si el mazo se
 * acabó y ya no se puede rebarajar, la ronda se cierra sin ganador.
 */
function pasarTurno(estado: Estado, eventos: readonly Evento[]): Resultado<ResultadoAccion> {
  const actual = jugadorEnTurno(estado);
  const turno = (estado.turno + 1) % estado.jugadores.length;
  const siguiente = estado.jugadores[turno];
  if (!siguiente) throw new Error('Estado de partida inconsistente');
  const pasado: Estado = {
    ...estado,
    jugadores: reemplazar(estado.jugadores, estado.turno, {
      ...actual,
      turnos: actual.turnos + 1,
    }),
    turno,
    paso: 'robar',
    bajoEsteTurno: false,
  };
  if (estado.mazo.length === 0 && estado.rebarajadas >= REBARAJADAS_MAXIMAS) {
    return cerrarRonda(pasado, eventos, null);
  }
  return aceptar(pasado, [...eventos, { tipo: 'turno', jugadorId: siguiente.id }]);
}

/**
 * Cierra la ronda: quien la ganó suma 0 y los demás suman lo que tienen en la mano; sin
 * ganador, todos suman su mano. Tras la última ronda termina la partida.
 */
function cerrarRonda(
  estado: Estado,
  eventos: readonly Evento[],
  ganadorId: string | null,
): Resultado<ResultadoAccion> {
  const resultado: ResultadoRonda = {
    ronda: estado.ronda,
    ganadorId,
    puntos: estado.jugadores.map((j) => ({
      jugadorId: j.id,
      puntos: j.id === ganadorId ? 0 : puntosDeMano(j.mano),
    })),
  };
  const jugadores = estado.jugadores.map((j, i) => ({
    ...j,
    puntos: j.puntos + (resultado.puntos[i]?.puntos ?? 0),
    rondasGanadas: j.rondasGanadas + (j.id === ganadorId ? 1 : 0),
  }));
  const cerrada: Estado = {
    ...estado,
    jugadores,
    resultados: [...estado.resultados, resultado],
    fase: { tipo: 'ronda_terminada', ganadorId },
  };
  const conResultado: Evento[] = [...eventos, { tipo: 'fin_ronda', resultado }];
  if (estado.ronda < estado.contratos.length) return aceptar(cerrada, conResultado);

  const campeon = ganadorDePartida(jugadores);
  return aceptar({ ...cerrada, fase: { tipo: 'terminada', ganadorId: campeon.id } }, [
    ...conResultado,
    { tipo: 'fin_partida', ganadorId: campeon.id },
  ]);
}

/** Pasa el turno o, si quien juega se quedó sin cartas, cierra la ronda. */
function seguir(estado: Estado, eventos: readonly Evento[], finDeTurno: boolean) {
  const jugador = jugadorEnTurno(estado);
  if (jugador.mano.length === 0) return cerrarRonda(estado, eventos, jugador.id);
  return finDeTurno ? pasarTurno(estado, eventos) : aceptar(estado, eventos);
}

function robarMazo(estado: Estado, jugador: Jugador): Resultado<ResultadoAccion> {
  let { mazo, pozo, rng, rebarajadas } = estado;
  const eventos: Evento[] = [];
  if (mazo.length === 0) {
    if (pozo.length <= 1) return rechazar('MAZO_VACIO');
    const arriba = pozo[pozo.length - 1] as Carta;
    const barajado = barajar(pozo.slice(0, -1), rng);
    mazo = barajado.elementos;
    rng = barajado.rng;
    pozo = [arriba];
    rebarajadas++;
    eventos.push({ tipo: 'rebarajado', cartas: mazo.length });
  }
  const carta = mazo[mazo.length - 1] as Carta;
  return aceptar(
    {
      ...estado,
      mazo: mazo.slice(0, -1),
      pozo,
      rng,
      rebarajadas,
      paso: 'jugar',
      jugadores: reemplazar(estado.jugadores, estado.turno, {
        ...jugador,
        mano: [...jugador.mano, carta],
      }),
    },
    [...eventos, { tipo: 'robo_mazo', jugadorId: jugador.id }],
  );
}

function robarPozo(estado: Estado, jugador: Jugador): Resultado<ResultadoAccion> {
  const carta = estado.pozo[estado.pozo.length - 1];
  if (!carta) return rechazar('POZO_VACIO');
  if (jugador.bajado && hayMazo(estado)) return rechazar('YA_TE_BAJASTE');
  return aceptar(
    {
      ...estado,
      pozo: estado.pozo.slice(0, -1),
      paso: 'jugar',
      jugadores: reemplazar(estado.jugadores, estado.turno, {
        ...jugador,
        mano: [...jugador.mano, carta],
      }),
    },
    [{ tipo: 'robo_pozo', jugadorId: jugador.id, carta }],
  );
}

function bajarse(
  estado: Estado,
  jugador: Jugador,
  grupos: readonly GrupoBajada[],
): Resultado<ResultadoAccion> {
  if (jugador.bajado) return rechazar('YA_TE_BAJASTE');
  if (jugador.turnos === 0) return rechazar('PRIMER_TURNO');
  const validada = validarBajada(jugador.mano, grupos, contratoActual(estado));
  if (!validada.ok) return rechazar(validada.error);

  const juegos: Juego[] = validada.combinaciones.map((combinacion, i) => ({
    ...combinacion,
    id: `${estado.ronda}-${estado.juegos.length + i + 1}`,
    jugadorId: jugador.id,
  }));
  const ids = new Set(grupos.flatMap((g) => g.cartaIds));
  const bajado: Estado = {
    ...estado,
    juegos: [...estado.juegos, ...juegos],
    bajoEsteTurno: true,
    jugadores: reemplazar(estado.jugadores, estado.turno, {
      ...jugador,
      bajado: true,
      mano: jugador.mano.filter((c) => !ids.has(c.id)),
    }),
  };
  return seguir(bajado, [{ tipo: 'bajo', jugadorId: jugador.id, juegos }], false);
}

function acomodar(
  estado: Estado,
  jugador: Jugador,
  cartaId: string,
  juegoId: string,
  punta: Punta | undefined,
): Resultado<ResultadoAccion> {
  if (!jugador.bajado) return rechazar('NO_TE_HAS_BAJADO');
  if (estado.bajoEsteTurno) return rechazar('RECIEN_BAJADO');
  const carta = jugador.mano.find((c) => c.id === cartaId);
  if (!carta) return rechazar('CARTA_NO_ESTA_EN_MANO');
  const juego = estado.juegos.find((j) => j.id === juegoId);
  if (!juego) return rechazar('JUEGO_NO_EXISTE');
  const extendido = extender(juego, carta, punta);
  if (!extendido) return rechazar('NO_CABE');

  const acomodado: Estado = {
    ...estado,
    juegos: estado.juegos.map((j) => (j.id === juegoId ? extendido : j)),
    jugadores: reemplazar(estado.jugadores, estado.turno, {
      ...jugador,
      mano: jugador.mano.filter((c) => c.id !== cartaId),
    }),
  };
  return seguir(acomodado, [{ tipo: 'acomodo', jugadorId: jugador.id, carta, juegoId }], false);
}

/** Bota una carta al pozo y termina el turno. Un comodín solo se bota si no queda otra carta. */
function botar(estado: Estado, jugador: Jugador, cartaId: string): Resultado<ResultadoAccion> {
  const carta = jugador.mano.find((c) => c.id === cartaId);
  if (!carta) return rechazar('CARTA_NO_ESTA_EN_MANO');
  if (carta.tipo === 'comodin' && jugador.mano.some((c) => c.tipo === 'normal')) {
    return rechazar('COMODIN_AL_POZO');
  }
  const botado: Estado = {
    ...estado,
    pozo: [...estado.pozo, carta],
    jugadores: reemplazar(estado.jugadores, estado.turno, {
      ...jugador,
      mano: jugador.mano.filter((c) => c.id !== cartaId),
    }),
  };
  return seguir(botado, [{ tipo: 'boto', jugadorId: jugador.id, carta }], true);
}

function siguienteRonda(estado: Estado): Resultado<ResultadoAccion> {
  if (estado.fase.tipo !== 'ronda_terminada') return rechazar('FASE_INVALIDA');
  const siguiente = estado.ronda + 1;
  // En las rondas de escala de 13 no se reparten comodines.
  const comodines = !contratoActual({ ronda: siguiente, contratos: estado.contratos }).larga;
  const ronda = repartirRonda(estado.jugadores, siguiente, estado.rng, comodines);
  const enTurno = ronda.jugadores[ronda.turno];
  if (!enTurno) throw new Error('Estado de partida inconsistente');
  return aceptar({ ...estado, ...ronda, fase: { tipo: 'jugando' } }, [
    { tipo: 'nueva_ronda', ronda: ronda.ronda },
    { tipo: 'turno', jugadorId: enTurno.id },
  ]);
}

function accionDeTurno(
  estado: Estado,
  jugador: Jugador,
  accion: AccionDeTurno,
): Resultado<ResultadoAccion> {
  if (accion.tipo === 'robar_mazo' || accion.tipo === 'robar_pozo') {
    if (estado.paso !== 'robar') return rechazar('YA_ROBASTE');
    return accion.tipo === 'robar_mazo' ? robarMazo(estado, jugador) : robarPozo(estado, jugador);
  }
  if (estado.paso !== 'jugar') return rechazar('DEBES_ROBAR');
  switch (accion.tipo) {
    case 'bajarse':
      return bajarse(estado, jugador, accion.grupos);
    case 'acomodar':
      return acomodar(estado, jugador, accion.cartaId, accion.juegoId, accion.punta);
    case 'botar':
      return botar(estado, jugador, accion.cartaId);
  }
}

/** Aplica la acción de un jugador y devuelve el estado nuevo con los eventos producidos. */
export function aplicar(
  estado: Estado,
  jugadorId: string,
  accion: Accion,
): Resultado<ResultadoAccion> {
  if (estado.fase.tipo === 'terminada') return rechazar('PARTIDA_TERMINADA');
  if (!estado.jugadores.some((j) => j.id === jugadorId)) return rechazar('JUGADOR_NO_EXISTE');
  if (accion.tipo === 'siguiente_ronda') return siguienteRonda(estado);
  if (estado.fase.tipo !== 'jugando') return rechazar('FASE_INVALIDA');
  const jugador = jugadorEnTurno(estado);
  if (jugador.id !== jugadorId) return rechazar('NO_ES_TU_TURNO');
  return accionDeTurno(estado, jugador, accion);
}

/** Dónde puede acomodar cada carta de su mano quien tiene el turno; vacío si no puede acomodar. */
export function acomodosPosibles(estado: Estado, jugadorId: string): ReturnType<typeof dondeCaben> {
  if (!puedeAcomodar(estado, jugadorId)) return [];
  const jugador = jugadorEnTurno(estado);
  return dondeCaben(estado.juegos, jugador.mano);
}

function esSuTurno(estado: Estado, jugadorId: string): boolean {
  return estado.fase.tipo === 'jugando' && jugadorEnTurno(estado).id === jugadorId;
}

/** Se puede robar del mazo, aunque haya que rebarajar el pozo para rellenarlo. */
function hayMazo(estado: Estado): boolean {
  return estado.mazo.length > 0 || estado.pozo.length > 1;
}

export function puedeRobarMazo(estado: Estado, jugadorId: string): boolean {
  return esSuTurno(estado, jugadorId) && estado.paso === 'robar' && hayMazo(estado);
}

/** Quien ya se bajó solo roba del mazo; del pozo únicamente si el mazo no alcanza. */
export function puedeRobarPozo(estado: Estado, jugadorId: string): boolean {
  return (
    esSuTurno(estado, jugadorId) &&
    estado.paso === 'robar' &&
    estado.pozo.length > 0 &&
    !(jugadorEnTurno(estado).bajado && hayMazo(estado))
  );
}

export function puedeBajarse(estado: Estado, jugadorId: string): boolean {
  if (!esSuTurno(estado, jugadorId) || estado.paso !== 'jugar') return false;
  const jugador = jugadorEnTurno(estado);
  return !jugador.bajado && jugador.turnos > 0;
}

export function puedeAcomodar(estado: Estado, jugadorId: string): boolean {
  return (
    esSuTurno(estado, jugadorId) &&
    estado.paso === 'jugar' &&
    jugadorEnTurno(estado).bajado &&
    !estado.bajoEsteTurno
  );
}

export function puedeBotar(estado: Estado, jugadorId: string): boolean {
  return esSuTurno(estado, jugadorId) && estado.paso === 'jugar';
}
