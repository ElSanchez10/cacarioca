import type { Carta, Palo } from '@cacarioca/shared';

export type Orden = 'llegada' | 'numero' | 'palo';

const PALOS: Palo[] = ['picas', 'corazones', 'diamantes', 'treboles'];

/** Clave de orden de una carta: los comodines van al final. */
function clave(carta: Carta, orden: Orden): number {
  if (carta.tipo === 'comodin') return 1_000;
  const palo = PALOS.indexOf(carta.palo);
  return orden === 'numero' ? carta.numero * 10 + palo : palo * 100 + carta.numero;
}

/** La mano en el orden elegido; `llegada` la deja como viene del servidor. Es estable. */
export function ordenarMano(mano: readonly Carta[], orden: Orden): Carta[] {
  if (orden === 'llegada') return [...mano];
  return mano
    .map((carta, i) => ({ carta, i }))
    .sort((a, b) => clave(a.carta, orden) - clave(b.carta, orden) || a.i - b.i)
    .map(({ carta }) => carta);
}
