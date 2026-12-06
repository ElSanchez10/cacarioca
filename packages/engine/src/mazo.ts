import type { Carta, Numero, Palo } from './tipos.js';

export const PALOS = [
  'picas',
  'corazones',
  'diamantes',
  'treboles',
] as const satisfies readonly Palo[];

const NUMEROS: readonly Numero[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
const COMODINES_POR_BARAJA = 2;

/** Barajas que se usan: 2 hasta 4 jugadores y 3 con más. */
export function barajasPara(jugadores: number): number {
  return jugadores <= 4 ? 2 : 3;
}

/**
 * Mazo de las barajas indicadas con 2 comodines cada una, o sin ellos si `comodines` es falso;
 * siempre en el mismo orden y con los mismos ids.
 */
export function crearMazo(barajas: number, comodines = true): Carta[] {
  const mazo: Carta[] = [];
  for (let baraja = 1; baraja <= barajas; baraja++) {
    for (const palo of PALOS) {
      for (const numero of NUMEROS) {
        mazo.push({ id: `${palo}-${numero}-${baraja}`, tipo: 'normal', palo, numero });
      }
    }
  }
  if (!comodines) return mazo;
  for (let n = 1; n <= barajas * COMODINES_POR_BARAJA; n++) {
    mazo.push({ id: `comodin-${n}`, tipo: 'comodin' });
  }
  return mazo;
}
