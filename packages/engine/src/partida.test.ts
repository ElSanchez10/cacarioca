import { describe, expect, it } from 'vitest';
import { crearRng } from './rng.js';
import { iniciarPartida, repartirRonda } from './partida.js';
import type { Estado, JugadorInicial } from './tipos.js';

function jugadores(cantidad: number): JugadorInicial[] {
  return Array.from({ length: cantidad }, (_, i) => ({ id: `j${i}`, nombre: `Jugador ${i}` }));
}

function partida(cantidad: number, semilla = 's'): Estado {
  const resultado = iniciarPartida({ jugadores: jugadores(cantidad), semilla });
  if (!resultado.ok) throw new Error(resultado.error);
  return resultado.valor;
}

function totalCartas(estado: Estado): number {
  return (
    estado.mazo.length +
    estado.pozo.length +
    estado.jugadores.reduce((suma, j) => suma + j.mano.length, 0)
  );
}

describe('iniciarPartida', () => {
  it('produce el mismo estado con la misma semilla y jugadores', () => {
    expect(partida(3)).toEqual(partida(3));
  });

  it('reparte distinto con otra semilla', () => {
    expect(partida(3, 'a').jugadores[0]?.mano).not.toEqual(partida(3, 'b').jugadores[0]?.mano);
  });

  it('empieza la ronda 1 en la versión 0, con el turno del primero y la mesa vacía', () => {
    expect(partida(2)).toMatchObject({
      version: 0,
      fase: { tipo: 'jugando' },
      ronda: 1,
      turno: 0,
      juegos: [],
    });
  });

  it('juega las 9 rondas salvo que se quite la de 3 escalas', () => {
    expect(partida(2).contratos).toHaveLength(9);
    const resultado = iniciarPartida({ jugadores: jugadores(2), semilla: 's', tresEscalas: false });
    expect(resultado.ok && resultado.valor.contratos).toHaveLength(8);
    expect(resultado.ok && resultado.valor.contratos.some((c) => c.escalas === 3 && !c.larga)).toBe(
      false,
    );
  });

  it('con 4 jugadores reparte 12 a cada uno, abre el pozo y deja 59 en el mazo', () => {
    const estado = partida(4);

    for (const jugador of estado.jugadores) expect(jugador.mano).toHaveLength(12);
    expect(estado.pozo).toHaveLength(1);
    expect(estado.mazo).toHaveLength(59);
  });

  it('con 5 jugadores juega con 162 cartas', () => {
    expect(totalCartas(partida(5))).toBe(162);
    expect(totalCartas(partida(2))).toBe(108);
  });

  it('no repite ninguna carta entre manos, mazo y pozo', () => {
    const estado = partida(6);
    const ids = [...estado.mazo, ...estado.pozo, ...estado.jugadores.flatMap((j) => j.mano)].map(
      (c) => c.id,
    );
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('nadie está bajado y todos parten con 0 puntos', () => {
    for (const jugador of partida(3).jugadores) {
      expect(jugador).toMatchObject({ bajado: false, puntos: 0 });
    }
  });

  it('nunca abre el pozo con un comodín', () => {
    for (let i = 0; i < 200; i++) {
      expect(partida(4, `semilla-${i}`).pozo[0]?.tipo).toBe('normal');
    }
  });

  it.each([1, 7])('rechaza %i jugadores', (cantidad) => {
    expect(iniciarPartida({ jugadores: jugadores(cantidad), semilla: 's' })).toEqual({
      ok: false,
      error: 'JUGADORES_INVALIDOS',
    });
  });

  it('rechaza ids repetidos y nombres vacíos', () => {
    const repetidos = [
      { id: 'a', nombre: 'Ana' },
      { id: 'a', nombre: 'Beto' },
    ];
    const vacio = [
      { id: 'a', nombre: 'Ana' },
      { id: 'b', nombre: ' ' },
    ];

    expect(iniciarPartida({ jugadores: repetidos, semilla: 's' }).ok).toBe(false);
    expect(iniciarPartida({ jugadores: vacio, semilla: 's' }).ok).toBe(false);
  });
});

describe('repartirRonda', () => {
  const base = partida(3);

  it('da el turno al jugador siguiente en cada ronda', () => {
    expect(
      [1, 2, 3, 4, 5, 6, 7].map((r) => repartirRonda(base.jugadores, r, base.rng).turno),
    ).toEqual([0, 1, 2, 0, 1, 2, 0]);
  });

  it('conserva los puntos, quita el bajado y limpia la mesa', () => {
    const jugadores = base.jugadores.map((j, i) => ({ ...j, puntos: i * 10, bajado: true }));
    const ronda = repartirRonda(jugadores, 2, crearRng('x'));

    expect(ronda.ronda).toBe(2);
    expect(ronda.juegos).toEqual([]);
    expect(ronda.jugadores.map((j) => [j.puntos, j.bajado, j.mano.length])).toEqual([
      [0, false, 12],
      [10, false, 12],
      [20, false, 12],
    ]);
  });
});
