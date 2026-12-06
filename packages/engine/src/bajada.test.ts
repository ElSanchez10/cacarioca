import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { aplicar } from './aplicar.js';
import { buscarBajada, comodinEnPunta, validarBajada } from './bajada.js';
import { cartas, estadoDePrueba } from './cartas.prueba.js';
import { CONTRATOS, contratoDe } from './rondas.js';
import { crearMazo } from './mazo.js';
import { barajar, crearRng } from './rng.js';

describe('buscarBajada', () => {
  it('encuentra dos tríos y deja el resto', () => {
    const mano = cartas('7♠ 7♥ 2♣ 7♦ K♣ K♦ K♠ 9♥');
    const grupos = buscarBajada(mano, contratoDe(1));
    expect(grupos?.map((g) => g.cartaIds.length)).toEqual([3, 3]);
  });

  it('usa el comodín cuando falta una carta', () => {
    const mano = cartas('7♠ 7♥ K♣ K♦ K♠ 🃏 2♦');
    expect(buscarBajada(mano, contratoDe(1))).not.toBeNull();
  });

  it('no usa el mismo comodín en dos combinaciones', () => {
    expect(buscarBajada(cartas('7♠ 7♥ K♣ K♦ 🃏 2♦'), contratoDe(1))).toBeNull();
    expect(buscarBajada(cartas('7♠ 7♥ K♣ K♦ 🃏 🃏'), contratoDe(1))).not.toBeNull();
  });

  it('encuentra escalas circulares para la ronda 7', () => {
    const mano = cartas('Q♥ K♥ A♥ 2♥ 3♠ 4♠ 5♠ 6♠ 9♣ 10♣ 🃏 Q♣');
    expect(buscarBajada(mano, contratoDe(7))?.length).toBe(3);
  });

  it('devuelve null si la mano no alcanza', () => {
    expect(buscarBajada(cartas('7♠ 7♥ 8♦ K♣ K♦ 2♠'), contratoDe(1))).toBeNull();
  });

  it('lo que encuentra siempre lo acepta el motor', () => {
    const mazo = crearMazo(2);
    fc.assert(
      fc.property(fc.string(), fc.integer({ min: 1, max: 7 }), (semilla, ronda) => {
        const mano = barajar(mazo, crearRng(semilla)).elementos.slice(0, 20);
        const grupos = buscarBajada(mano, CONTRATOS[ronda - 1] ?? contratoDe(1));
        if (!grupos) return;
        const estado = estadoDePrueba({}, { paso: 'jugar', ronda }, { a: { turnos: 1 } });
        const conMano = {
          ...estado,
          jugadores: estado.jugadores.map((j) => (j.id === 'a' ? { ...j, mano } : j)),
        };
        expect(aplicar(conMano, 'a', { tipo: 'bajarse', grupos }).ok).toBe(true);
      }),
      { numRuns: 300 },
    );
  });
});

describe('validarBajada', () => {
  const mano = cartas('7♠ 7♥ 7♦ K♣ K♦ 🃏 3♥ 4♥ 5♥ 6♥');
  const ids = (...posiciones: number[]) => posiciones.map((i) => mano[i]?.id ?? '');

  it('devuelve las combinaciones si los grupos cumplen el contrato', () => {
    const resultado = validarBajada(
      mano,
      [{ cartaIds: ids(0, 1, 2) }, { cartaIds: ids(3, 4, 5) }],
      contratoDe(1),
    );
    expect(resultado.ok && resultado.combinaciones.map((c) => c.tipo)).toEqual(['trio', 'trio']);
  });

  it('indica qué grupo no forma combinación', () => {
    expect(
      validarBajada(mano, [{ cartaIds: ids(0, 1, 2) }, { cartaIds: ids(3, 6, 7) }], contratoDe(1)),
    ).toEqual({ ok: false, error: 'COMBINACION_INVALIDA', grupo: 1 });
  });

  it('al bajarse, el trío lleva exactamente 3 cartas y la escala exactamente 4', () => {
    expect(
      validarBajada(
        mano,
        [{ cartaIds: ids(0, 1, 2, 5) }, { cartaIds: ids(6, 7, 8, 9) }],
        contratoDe(2),
      ),
    ).toEqual({ ok: false, error: 'COMBINACION_INVALIDA', grupo: 0 });
    expect(
      validarBajada(
        mano,
        [{ cartaIds: ids(0, 1, 2) }, { cartaIds: ids(6, 7, 8, 9, 5) }],
        contratoDe(2),
      ),
    ).toEqual({ ok: false, error: 'COMBINACION_INVALIDA', grupo: 1 });
    expect(
      validarBajada(
        mano,
        [{ cartaIds: ids(0, 1, 2) }, { cartaIds: ids(6, 7, 8, 9) }],
        contratoDe(2),
      ).ok,
    ).toBe(true);
  });

  it('cuenta los tríos y escalas que no cumplen el contrato', () => {
    expect(
      validarBajada(
        mano,
        [{ cartaIds: ids(0, 1, 2) }, { cartaIds: ids(6, 7, 8, 9) }],
        contratoDe(1),
      ),
    ).toEqual({ ok: false, error: 'CONTRATO_INCOMPLETO', trios: 1, escalas: 1 });
    expect(validarBajada(mano, [], contratoDe(1))).toEqual({
      ok: false,
      error: 'CONTRATO_INCOMPLETO',
      trios: 0,
      escalas: 0,
    });
  });

  it('rechaza cartas repetidas o ajenas', () => {
    expect(
      validarBajada(mano, [{ cartaIds: ids(0, 1, 2) }, { cartaIds: ids(0, 4, 5) }], contratoDe(1)),
    ).toEqual({ ok: false, error: 'CARTA_NO_ESTA_EN_MANO' });
  });
});

describe('comodinEnPunta', () => {
  it('detecta si el comodín puede ir en cualquiera de las dos puntas', () => {
    expect(comodinEnPunta(cartas('🃏 5♥ 6♥ 7♥'))).toBe(true);
    expect(comodinEnPunta(cartas('4♥ 🃏 6♥ 7♥'))).toBe(false);
    expect(comodinEnPunta(cartas('4♥ 5♥ 6♥ 7♥'))).toBe(false);
    expect(comodinEnPunta(cartas('7♠ 7♥ 🃏'))).toBe(false);
  });
});

describe('escalas largas', () => {
  it('busca y valida la escala sucia con comodines y la real de un solo palo', () => {
    const sucia = cartas('K♠ 2♥ 3♦ 4♣ 5♠ 6♥ 🃏 8♣ 9♠ 10♥ J♦ Q♣ A♠ 7♣');
    const grupos = buscarBajada(sucia, contratoDe(8));
    expect(grupos?.[0]?.cartaIds).toHaveLength(13);
    expect(validarBajada(sucia, grupos ?? [], contratoDe(8)).ok).toBe(true);
    expect(buscarBajada(sucia, contratoDe(9))).toBeNull();

    const real = cartas('A♦ 2♦ 3♦ 4♦ 5♦ 6♦ 7♦ 8♦ 9♦ 10♦ J♦ Q♦ K♦ 🃏');
    const deReal = buscarBajada(real, contratoDe(9));
    expect(deReal?.[0]?.cartaIds).toHaveLength(13);
    expect(validarBajada(real, deReal ?? [], contratoDe(9)).ok).toBe(true);
  });

  it('en una ronda de escala larga se baja un solo grupo', () => {
    const mano = cartas('A♦ 2♦ 3♦ 4♦ 5♦ 6♦ 7♦ 8♦ 9♦ 10♦ J♦ Q♦ K♦');
    const todas = mano.map((c) => c.id);
    expect(
      validarBajada(
        mano,
        [{ cartaIds: todas.slice(0, 6) }, { cartaIds: todas.slice(6) }],
        contratoDe(9),
      ),
    ).toEqual({ ok: false, error: 'CONTRATO_INCOMPLETO', trios: 0, escalas: 2 });
  });
});
