import { avanzar, MAX_ESCALA, MIN_ESCALA, MIN_TRIO } from './combinaciones.js';
import { barajasPara, crearMazo } from './mazo.js';
import type { Carta, Estado, Juego, VistaPublica } from './tipos.js';

const MAZOS = new Map<string, Map<string, Carta>>();

/** Cartas del mazo de referencia por id, según la cantidad de barajas y si lleva comodines. */
function mazoDeReferencia(barajas: number, comodines = true): Map<string, Carta> {
  const clave = `${barajas}:${comodines}`;
  let mazo = MAZOS.get(clave);
  if (!mazo) {
    mazo = new Map(crearMazo(barajas, comodines).map((c) => [c.id, c]));
    MAZOS.set(clave, mazo);
  }
  return mazo;
}

function mismaCarta(a: Carta, b: Carta | undefined): boolean {
  if (!b || a.tipo !== b.tipo) return false;
  return (
    a.tipo === 'comodin' || (b.tipo === 'normal' && a.palo === b.palo && a.numero === b.numero)
  );
}

/** Todos los textos que aparecen en un valor, recorriéndolo entero. */
function textosDe(valor: unknown, textos = new Set<string>()): Set<string> {
  if (typeof valor === 'string') textos.add(valor);
  else if (valor && typeof valor === 'object') {
    for (const interno of Object.values(valor)) textosDe(interno, textos);
  }
  return textos;
}

function todasLasCartas(estado: Estado): Carta[] {
  return [
    ...estado.mazo,
    ...estado.pozo,
    ...estado.jugadores.flatMap((j) => j.mano),
    ...estado.juegos.flatMap((j) => j.cartas),
  ];
}

function problemasDelJuego(juego: Juego): string[] {
  const comodines = juego.cartas.filter((c) => c.tipo === 'comodin').length;
  if (comodines > 1 && juego.tipo !== 'larga') {
    return [`el juego ${juego.id} tiene ${comodines} comodines`];
  }
  if (juego.tipo === 'larga') {
    if (juego.cartas.length !== MAX_ESCALA)
      return [`la escala larga ${juego.id} no tiene 13 cartas`];
    const palos = new Set(juego.cartas.flatMap((c) => (c.tipo === 'normal' ? [c.palo] : [])));
    if (juego.larga === 'real' && (comodines > 0 || palos.size > 1)) {
      return [`la escala real ${juego.id} mezcla palos o lleva comodín`];
    }
    return juego.cartas.flatMap((c, i) =>
      c.tipo === 'normal' && c.numero !== i + 1
        ? [`la escala ${juego.id} tiene ${c.id} fuera de lugar`]
        : [],
    );
  }
  if (juego.tipo === 'trio') {
    if (juego.cartas.length < MIN_TRIO) return [`el trío ${juego.id} tiene menos de 3 cartas`];
    return juego.cartas.some((c) => c.tipo === 'normal' && c.numero !== juego.numero)
      ? [`el trío ${juego.id} mezcla números`]
      : [];
  }
  if (juego.cartas.length < MIN_ESCALA || juego.cartas.length > MAX_ESCALA) {
    return [`la escala ${juego.id} tiene ${juego.cartas.length} cartas`];
  }
  return juego.cartas.flatMap((c, i) =>
    c.tipo === 'normal' && (c.palo !== juego.palo || c.numero !== avanzar(juego.inicio, i))
      ? [`la escala ${juego.id} tiene ${c.id} fuera de lugar`]
      : [],
  );
}

/**
 * Reglas que todo estado de partida debe cumplir: todas las cartas del mazo, cada una una vez,
 * juegos válidos, turno y ronda válidos. Devuelve cada violación.
 */
export function problemasDelEstado(estado: Estado): string[] {
  const problemas: string[] = [];
  const comodines = !estado.contratos[estado.ronda - 1]?.larga;
  const mazo = mazoDeReferencia(barajasPara(estado.jugadores.length), comodines);
  const cartas = todasLasCartas(estado);
  if (cartas.length !== mazo.size)
    problemas.push(`hay ${cartas.length} cartas en lugar de ${mazo.size}`);
  if (new Set(cartas.map((c) => c.id)).size !== cartas.length)
    problemas.push('hay cartas repetidas');
  for (const carta of cartas) {
    if (!mismaCarta(carta, mazo.get(carta.id))) {
      problemas.push(`la carta ${carta.id} no es una carta del mazo`);
    }
  }
  problemas.push(...estado.juegos.flatMap(problemasDelJuego));
  if (!Number.isInteger(estado.turno) || !estado.jugadores[estado.turno]) {
    problemas.push(`el turno ${estado.turno} no apunta a un jugador`);
  }
  if (estado.ronda < 1 || estado.ronda > estado.contratos.length)
    problemas.push(`la ronda ${estado.ronda} no existe`);
  const ids = estado.jugadores.map((j) => j.id);
  for (const juego of estado.juegos) {
    if (!ids.includes(juego.jugadorId)) problemas.push(`${juego.jugadorId} no es un jugador`);
    if (!estado.jugadores.find((j) => j.id === juego.jugadorId)?.bajado) {
      problemas.push(`el juego ${juego.id} es de alguien que no se bajó`);
    }
  }
  if (estado.fase.tipo === 'jugando' && estado.jugadores.some((j) => j.mano.length === 0)) {
    problemas.push('alguien sigue jugando sin cartas');
  }
  if (estado.fase.tipo !== 'jugando') {
    const { ganadorId } = estado.fase;
    if (ganadorId !== null && !ids.includes(ganadorId)) {
      problemas.push(`el ganador ${ganadorId} no es un jugador`);
    }
    if (estado.fase.tipo === 'terminada' && ganadorId === null) {
      problemas.push('la partida terminó sin ganador');
    }
  }
  const sumados = estado.resultados.reduce(
    (suma, r) => suma + r.puntos.reduce((s, p) => s + p.puntos, 0),
    0,
  );
  if (sumados !== estado.jugadores.reduce((suma, j) => suma + j.puntos, 0)) {
    problemas.push('los puntos acumulados no coinciden con los resultados');
  }
  return problemas;
}

/** Comprueba que la vista de un jugador no contenga cartas que ese jugador no puede ver. */
export function problemasDeVista(estado: Estado, vista: VistaPublica): string[] {
  const propio = estado.jugadores.find((j) => j.id === vista.jugadorId);
  if (!propio) return [`${vista.jugadorId} no es un jugador de la partida`];
  const mazo = mazoDeReferencia(barajasPara(estado.jugadores.length));
  const visibles = new Set([
    ...propio.mano.map((c) => c.id),
    ...estado.pozo.slice(-1).map((c) => c.id),
    ...estado.juegos.flatMap((j) => j.cartas.map((c) => c.id)),
  ]);
  // La mano y los juegos se comparan aparte; el resto de la vista se recorre entero.
  const { mano, juegos, ...resto } = vista;
  const problemas = [...textosDe(resto)]
    .filter((texto) => mazo.has(texto) && !visibles.has(texto))
    .map((id) => `la vista de ${vista.jugadorId} muestra la carta oculta ${id}`);
  if (mano.length !== propio.mano.length || mano.some((c, i) => c.id !== propio.mano[i]?.id)) {
    problemas.push(`la vista de ${vista.jugadorId} no muestra su mano exacta`);
  }
  if (juegos !== estado.juegos) {
    problemas.push(`la vista de ${vista.jugadorId} no muestra los juegos de la mesa`);
  }
  return problemas;
}

/** Congela el valor y todo lo que contiene, para detectar mutaciones. */
export function congelar<T>(valor: T): T {
  if (valor && typeof valor === 'object') {
    for (const interno of Object.values(valor)) congelar(interno);
    Object.freeze(valor);
  }
  return valor;
}
