import { cartaParaBotar } from './automatica.js';
import { buscarBajada } from './bajada.js';
import { avanzar } from './combinaciones.js';
import type { Accion, Carta, Contrato, VistaPublica } from './tipos.js';

/**
 * Qué tanto sirve una carta para el contrato: en tríos, cuántas del mismo número hay, hasta 3;
 * en escalas, cuántos números del mismo palo hay en la mejor ventana de 4 que la contiene. Las
 * cartas que sobran (una cuarta del mismo número o un duplicado exacto) no sirven.
 */
function utilidad(carta: Carta, mano: readonly Carta[], contrato: Contrato): number {
  if (carta.tipo === 'comodin') return Number.POSITIVE_INFINITY;
  const normales = mano.filter((c) => c.tipo === 'normal');
  if (contrato.larga) {
    // Sirve la primera carta de cada número; en la real, más cuantos más números tenga su palo.
    const repetida = normales.some(
      (c) =>
        c.id !== carta.id &&
        c.numero === carta.numero &&
        (contrato.larga === 'sucia' || c.palo === carta.palo) &&
        normales.indexOf(c) < normales.indexOf(carta),
    );
    if (repetida) return 0;
    if (contrato.larga === 'sucia') return 1;
    return new Set(normales.filter((c) => c.palo === carta.palo).map((c) => c.numero)).size;
  }
  const mismoNumero = normales.filter((c) => c.numero === carta.numero);
  const posicion = mismoNumero.findIndex((c) => c.id === carta.id);
  const duplicada = mismoNumero.some((c, i) => i < posicion && c.palo === carta.palo);
  let valor = 0;
  if (contrato.trios > 0 && posicion < 3) valor = Math.min(mismoNumero.length, 3);
  if (contrato.escalas > 0 && !duplicada) {
    const numeros = new Set(normales.filter((c) => c.palo === carta.palo).map((c) => c.numero));
    for (let desplazamiento = 0; desplazamiento < 4; desplazamiento++) {
      const inicio = avanzar(carta.numero, -desplazamiento);
      const presentes = [0, 1, 2, 3].filter((i) => numeros.has(avanzar(inicio, i))).length;
      valor = Math.max(valor, presentes);
    }
  }
  return valor;
}

/** Carta que menos sirve para el contrato; entre las que sirven igual, la que más puntos vale. */
export function peorCarta(mano: readonly Carta[], contrato: Contrato): Carta | null {
  const minimo = Math.min(...mano.map((c) => utilidad(c, mano, contrato)));
  return (
    cartaParaBotar(mano.filter((c) => utilidad(c, mano, contrato) === minimo)) ??
    cartaParaBotar(mano)
  );
}

/**
 * Jugador automático mínimo: roba del pozo si con esa carta completa el contrato y si no del mazo, se
 * baja en cuanto puede, acomoda todo lo que cabe y bota la carta que menos le sirve.
 */
export function decidir(vista: VistaPublica): Accion | null {
  if (vista.fase.tipo === 'ronda_terminada') return { tipo: 'siguiente_ronda' };
  if (vista.fase.tipo !== 'jugando' || vista.turnoDe !== vista.jugadorId) return null;
  if (vista.paso === 'robar') {
    const pozo = vista.pozo;
    const sirve =
      pozo !== null &&
      !vista.jugadores.find((j) => j.id === vista.jugadorId)?.bajado &&
      utilidad(pozo, [...vista.mano, pozo], vista.contrato) >= 3 &&
      buscarBajada(vista.mano, vista.contrato) === null &&
      buscarBajada([...vista.mano, pozo], vista.contrato) !== null;
    if (vista.puedeRobarPozo && (sirve || !vista.puedeRobarMazo)) return { tipo: 'robar_pozo' };
    return vista.puedeRobarMazo ? { tipo: 'robar_mazo' } : null;
  }
  if (vista.bajada) return { tipo: 'bajarse', grupos: vista.bajada };
  const [acomodo] = vista.acomodos;
  if (acomodo) {
    return {
      tipo: 'acomodar',
      cartaId: acomodo.cartaId,
      juegoId: acomodo.juegoId,
      ...(acomodo.punta ? { punta: acomodo.punta } : {}),
    };
  }
  const carta = peorCarta(vista.mano, vista.contrato);
  return carta ? { tipo: 'botar', cartaId: carta.id } : null;
}
