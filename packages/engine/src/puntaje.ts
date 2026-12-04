import type { Carta, Jugador } from './tipos.js';

/** Puntos de una carta que queda en la mano: 2–9 su número; 10, J, Q y K, 10; As 20; comodín 30. */
export function puntosDe(carta: Carta): number {
  if (carta.tipo === 'comodin') return 30;
  if (carta.numero === 1) return 20;
  return Math.min(carta.numero, 10);
}

export function puntosDeMano(mano: readonly Carta[]): number {
  return mano.reduce((suma, carta) => suma + puntosDe(carta), 0);
}

/** Gana quien tiene menos puntos; en empate, quien ganó más rondas y, si sigue, el primero en el orden. */
export function ganadorDePartida(jugadores: readonly Jugador[]): Jugador {
  const [primero, ...resto] = jugadores;
  if (!primero) throw new Error('La partida no tiene jugadores');
  return resto.reduce(
    (mejor, j) =>
      j.puntos < mejor.puntos ||
      (j.puntos === mejor.puntos && j.rondasGanadas > mejor.rondasGanadas)
        ? j
        : mejor,
    primero,
  );
}
