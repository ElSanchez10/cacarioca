import { iniciarPartida } from './partida.js';
import type { Carta, Estado, Jugador, Numero, Palo } from './tipos.js';

const PALOS: Record<string, Palo> = {
  '♠': 'picas',
  '♥': 'corazones',
  '♦': 'diamantes',
  '♣': 'treboles',
};
const NUMEROS: Record<string, Numero> = { A: 1, J: 11, Q: 12, K: 13 };

let siguienteId = 0;

/** Carta a partir de un texto como `7♠`, `Q♥` o `🃏`, con un id nuevo. */
export function carta(texto: string): Carta {
  const id = `c${siguienteId++}`;
  if (texto === '🃏') return { id, tipo: 'comodin' };
  const palo = PALOS[texto.slice(-1)];
  const rango = texto.slice(0, -1);
  const numero = NUMEROS[rango] ?? (Number(rango) as Numero);
  if (!palo) throw new Error(`Carta inválida: ${texto}`);
  return { id, tipo: 'normal', palo, numero };
}

/** Cartas separadas por espacios, como `7♠ 7♥ 🃏`. */
export function cartas(texto: string): Carta[] {
  return texto === '' ? [] : texto.split(' ').map(carta);
}

/**
 * Partida de Ana (`a`), Beto (`b`) y Caro (`c`) en la ronda 1, turno de Ana por robar, con las
 * manos y cambios indicados.
 */
export function estadoDePrueba(
  manos: Partial<Record<'a' | 'b' | 'c', string>> = {},
  cambios: Partial<Estado> = {},
  jugadores: Partial<Record<'a' | 'b' | 'c', Partial<Jugador>>> = {},
): Estado {
  const resultado = iniciarPartida({
    jugadores: [
      { id: 'a', nombre: 'Ana' },
      { id: 'b', nombre: 'Beto' },
      { id: 'c', nombre: 'Caro' },
    ],
    semilla: 'prueba',
  });
  if (!resultado.ok) throw new Error(resultado.error);
  const estado = resultado.valor;
  return {
    ...estado,
    jugadores: estado.jugadores.map((j) => {
      const id = j.id as 'a' | 'b' | 'c';
      const mano = manos[id];
      return { ...j, ...(mano === undefined ? {} : { mano: cartas(mano) }), ...jugadores[id] };
    }),
    ...cambios,
  };
}
