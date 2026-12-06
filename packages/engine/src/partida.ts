import { barajasPara, crearMazo } from './mazo.js';
import { barajar, crearRng } from './rng.js';
import { CARTAS_POR_JUGADOR, contratosDePartida } from './rondas.js';
import type {
  Carta,
  ConfigPartida,
  Estado,
  EstadoRng,
  Jugador,
  JugadorInicial,
  Resultado,
} from './tipos.js';

export const JUGADORES_MIN = 2;
export const JUGADORES_MAX = 6;

function jugadoresValidos(jugadores: readonly JugadorInicial[]): boolean {
  if (jugadores.length < JUGADORES_MIN || jugadores.length > JUGADORES_MAX) return false;
  if (new Set(jugadores.map((j) => j.id)).size !== jugadores.length) return false;
  return jugadores.every((j) => j.id.trim() !== '' && j.nombre.trim() !== '');
}

function sacar(mazo: Carta[]): Carta {
  const carta = mazo.pop();
  if (!carta) throw new Error('El mazo está vacío');
  return carta;
}

/**
 * Baraja y reparte la ronda indicada: 12 cartas a cada jugador y una al pozo, que no puede ser
 * comodín. Sin `comodines`, el mazo se arma sin ellos. Conserva los puntos, limpia la mesa y los turnos jugados y da el turno al jugador que toca según la ronda.
 */
export function repartirRonda(
  jugadores: readonly Jugador[],
  ronda: number,
  rng: EstadoRng,
  comodines = true,
): Pick<
  Estado,
  | 'ronda'
  | 'jugadores'
  | 'turno'
  | 'mazo'
  | 'pozo'
  | 'juegos'
  | 'paso'
  | 'bajoEsteTurno'
  | 'rebarajadas'
  | 'rng'
> {
  const barajado = barajar(crearMazo(barajasPara(jugadores.length), comodines), rng);
  const mazo = barajado.elementos;

  const manos: Carta[][] = jugadores.map(() => []);
  for (let i = 0; i < CARTAS_POR_JUGADOR; i++) {
    for (const mano of manos) mano.push(sacar(mazo));
  }

  // Los comodines pasan al fondo hasta que salga una carta normal.
  let inicial = sacar(mazo);
  while (inicial.tipo === 'comodin') {
    mazo.unshift(inicial);
    inicial = sacar(mazo);
  }

  return {
    ronda,
    jugadores: jugadores.map((j, i) => ({ ...j, mano: manos[i] ?? [], bajado: false, turnos: 0 })),
    turno: (ronda - 1) % jugadores.length,
    mazo,
    pozo: [inicial],
    juegos: [],
    paso: 'robar',
    bajoEsteTurno: false,
    rebarajadas: 0,
    rng: barajado.rng,
  };
}

/** Partida nueva con los jugadores en el orden dado; la primera ronda la empieza el primero. */
export function iniciarPartida(config: ConfigPartida): Resultado<Estado> {
  if (!jugadoresValidos(config.jugadores)) return { ok: false, error: 'JUGADORES_INVALIDOS' };
  const jugadores = config.jugadores.map(({ id, nombre }) => ({
    id,
    nombre,
    mano: [],
    bajado: false,
    turnos: 0,
    puntos: 0,
    rondasGanadas: 0,
  }));
  return {
    ok: true,
    valor: {
      version: 0,
      fase: { tipo: 'jugando' },
      contratos: contratosDePartida(config.tresEscalas),
      resultados: [],
      ...repartirRonda(jugadores, 1, crearRng(config.semilla)),
    },
  };
}
