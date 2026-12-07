import { describe, expect, it } from 'vitest';
import { aplicar } from './aplicar.js';
import { carta, cartas, estadoDePrueba } from './cartas.prueba.js';
import { formarEscala, formarTrio } from './combinaciones.js';
import { contratosDePartida } from './rondas.js';
import type { Accion, Carta, Estado, Juego, ResultadoAccion } from './tipos.js';

function aplicado(estado: Estado, jugadorId: string, accion: Accion): ResultadoAccion {
  const resultado = aplicar(estado, jugadorId, accion);
  if (!resultado.ok) throw new Error(resultado.error);
  return resultado.valor;
}

function mano(estado: Estado, jugadorId: string): readonly Carta[] {
  return estado.jugadores.find((j) => j.id === jugadorId)?.mano ?? [];
}

function ids(estado: Estado, jugadorId: string, ...posiciones: number[]): string[] {
  return posiciones.map((i) => mano(estado, jugadorId)[i]?.id ?? '');
}

/** Turno de Ana tras robar, en su segundo turno de la ronda. */
function listaParaJugar(manoAna: string, cambios: Partial<Estado> = {}): Estado {
  return estadoDePrueba({ a: manoAna }, { paso: 'jugar', ...cambios }, { a: { turnos: 1 } });
}

function juego(texto: string, id: string, jugadorId = 'b'): Juego {
  const lista = cartas(texto);
  const combinacion = formarTrio(lista) ?? formarEscala(lista);
  if (!combinacion) throw new Error(`Combinación inválida: ${texto}`);
  return { ...combinacion, id, jugadorId };
}

describe('turno', () => {
  it('rechaza a quien no tiene el turno', () => {
    expect(aplicar(estadoDePrueba(), 'b', { tipo: 'robar_mazo' })).toEqual({
      ok: false,
      error: 'NO_ES_TU_TURNO',
    });
  });

  it('robar del mazo pasa la carta de arriba a la mano y sube la versión', () => {
    const estado = estadoDePrueba();
    const arriba = estado.mazo.at(-1);
    const { estado: despues, eventos } = aplicado(estado, 'a', { tipo: 'robar_mazo' });

    expect(mano(despues, 'a').at(-1)).toEqual(arriba);
    expect(despues.mazo).toHaveLength(estado.mazo.length - 1);
    expect(despues).toMatchObject({ paso: 'jugar', version: estado.version + 1 });
    expect(eventos).toEqual([{ tipo: 'robo_mazo', jugadorId: 'a' }]);
  });

  it('robar del pozo toma solo la carta de arriba y la anuncia', () => {
    const pozo = cartas('3♠ 9♥');
    const { estado, eventos } = aplicado(estadoDePrueba({}, { pozo }), 'a', { tipo: 'robar_pozo' });

    expect(estado.pozo).toEqual([pozo[0]]);
    expect(mano(estado, 'a').at(-1)).toEqual(pozo[1]);
    expect(eventos).toEqual([{ tipo: 'robo_pozo', jugadorId: 'a', carta: pozo[1] }]);
  });

  it('tras robar no se puede robar otra vez', () => {
    const { estado } = aplicado(estadoDePrueba(), 'a', { tipo: 'robar_mazo' });
    expect(aplicar(estado, 'a', { tipo: 'robar_mazo' })).toEqual({
      ok: false,
      error: 'YA_ROBASTE',
    });
    expect(aplicar(estado, 'a', { tipo: 'robar_pozo' })).toEqual({
      ok: false,
      error: 'YA_ROBASTE',
    });
  });

  it('antes de robar no se puede botar ni bajarse', () => {
    const estado = estadoDePrueba({ a: '7♠ 8♠' });
    expect(aplicar(estado, 'a', { tipo: 'botar', cartaId: ids(estado, 'a', 0)[0] ?? '' })).toEqual({
      ok: false,
      error: 'DEBES_ROBAR',
    });
    expect(aplicar(estado, 'a', { tipo: 'bajarse', grupos: [] })).toEqual({
      ok: false,
      error: 'DEBES_ROBAR',
    });
  });

  it('con el mazo vacío rebaraja el pozo menos su carta de arriba', () => {
    const pozo = cartas('2♠ 3♠ 4♠ 5♠');
    const { estado, eventos } = aplicado(estadoDePrueba({}, { mazo: [], pozo }), 'a', {
      tipo: 'robar_mazo',
    });

    expect(estado.pozo).toEqual([pozo[3]]);
    expect(estado.mazo).toHaveLength(2);
    expect([...estado.mazo, mano(estado, 'a').at(-1)].map((c) => c?.id).sort()).toEqual(
      pozo
        .slice(0, 3)
        .map((c) => c.id)
        .sort(),
    );
    expect(eventos).toEqual([
      { tipo: 'rebarajado', cartas: 3 },
      { tipo: 'robo_mazo', jugadorId: 'a' },
    ]);
  });

  it('sin mazo y con una sola carta en el pozo, solo se puede robar del pozo', () => {
    const estado = estadoDePrueba({}, { mazo: [], pozo: cartas('2♠') });
    expect(aplicar(estado, 'a', { tipo: 'robar_mazo' })).toEqual({
      ok: false,
      error: 'MAZO_VACIO',
    });
    expect(aplicar(estado, 'a', { tipo: 'robar_pozo' }).ok).toBe(true);
  });

  it('quien ya se bajó no puede robar del pozo', () => {
    const estado = estadoDePrueba(
      {},
      { pozo: cartas('3♠ 9♥') },
      { a: { bajado: true, turnos: 2 } },
    );
    expect(aplicar(estado, 'a', { tipo: 'robar_pozo' })).toEqual({
      ok: false,
      error: 'YA_TE_BAJASTE',
    });
    expect(aplicar(estado, 'a', { tipo: 'robar_mazo' }).ok).toBe(true);
  });

  it('quien ya se bajó roba del pozo si el mazo no alcanza', () => {
    const estado = estadoDePrueba(
      {},
      { mazo: [], pozo: cartas('2♠') },
      { a: { bajado: true, turnos: 2 } },
    );
    expect(aplicar(estado, 'a', { tipo: 'robar_pozo' }).ok).toBe(true);
  });

  it('botar deja la carta en el pozo y pasa el turno al siguiente, que debe robar', () => {
    const estado = listaParaJugar('7♠ 8♥');
    const [siete] = mano(estado, 'a');
    const { estado: despues, eventos } = aplicado(estado, 'a', {
      tipo: 'botar',
      cartaId: siete?.id ?? '',
    });

    expect(despues.pozo.at(-1)).toEqual(siete);
    expect(mano(despues, 'a')).toHaveLength(1);
    expect(despues).toMatchObject({ turno: 1, paso: 'robar' });
    expect(despues.jugadores[0]?.turnos).toBe(2);
    expect(eventos).toEqual([
      { tipo: 'boto', jugadorId: 'a', carta: siete },
      { tipo: 'turno', jugadorId: 'b' },
    ]);
  });

  it('después de Caro vuelve a jugar Ana', () => {
    const estado = estadoDePrueba({ c: '7♠ 8♥' }, { turno: 2, paso: 'jugar' });
    const { estado: despues } = aplicado(estado, 'c', {
      tipo: 'botar',
      cartaId: ids(estado, 'c', 0)[0] ?? '',
    });
    expect(despues.turno).toBe(0);
  });

  it('no se puede botar un comodín si queda otra carta', () => {
    const estado = listaParaJugar('🃏 8♥');
    expect(aplicar(estado, 'a', { tipo: 'botar', cartaId: ids(estado, 'a', 0)[0] ?? '' })).toEqual({
      ok: false,
      error: 'COMODIN_AL_POZO',
    });
  });

  it('se bota un comodín si es lo único que queda en la mano', () => {
    const estado = listaParaJugar('🃏 🃏');
    expect(aplicar(estado, 'a', { tipo: 'botar', cartaId: ids(estado, 'a', 0)[0] ?? '' }).ok).toBe(
      true,
    );
  });

  it('rechaza botar una carta que no está en la mano', () => {
    expect(aplicar(listaParaJugar('7♠'), 'a', { tipo: 'botar', cartaId: 'otra' })).toEqual({
      ok: false,
      error: 'CARTA_NO_ESTA_EN_MANO',
    });
  });

  it('nada se aplica en una partida terminada', () => {
    const estado = estadoDePrueba({}, { fase: { tipo: 'terminada', ganadorId: 'a' } });
    expect(aplicar(estado, 'a', { tipo: 'robar_mazo' })).toEqual({
      ok: false,
      error: 'PARTIDA_TERMINADA',
    });
  });
});

describe('bajarse', () => {
  const dosTrios = '7♠ 7♥ 7♦ K♣ K♦ 🃏 2♠';

  it('en el primer turno propio de la ronda se rechaza', () => {
    const estado = estadoDePrueba({ a: dosTrios }, { paso: 'jugar' });
    expect(
      aplicar(estado, 'a', {
        tipo: 'bajarse',
        grupos: [{ cartaIds: ids(estado, 'a', 0, 1, 2) }, { cartaIds: ids(estado, 'a', 3, 4, 5) }],
      }),
    ).toEqual({ ok: false, error: 'PRIMER_TURNO' });
  });

  it('con dos tríos en la ronda 1 los deja en la mesa a su nombre y los saca de la mano', () => {
    const estado = listaParaJugar(dosTrios);
    const { estado: despues, eventos } = aplicado(estado, 'a', {
      tipo: 'bajarse',
      grupos: [{ cartaIds: ids(estado, 'a', 0, 1, 2) }, { cartaIds: ids(estado, 'a', 3, 4, 5) }],
    });

    expect(despues.juegos).toHaveLength(2);
    expect(despues.juegos.map((j) => [j.tipo, j.jugadorId])).toEqual([
      ['trio', 'a'],
      ['trio', 'a'],
    ]);
    expect(mano(despues, 'a').map((c) => c.id)).toEqual(ids(estado, 'a', 6));
    expect(despues.jugadores[0]?.bajado).toBe(true);
    expect(despues).toMatchObject({ bajoEsteTurno: true, paso: 'jugar', turno: 0 });
    expect(eventos).toEqual([{ tipo: 'bajo', jugadorId: 'a', juegos: despues.juegos }]);
  });

  it('en la ronda 1, un trío y una escala no cumplen el contrato', () => {
    const estado = listaParaJugar('7♠ 7♥ 7♦ 3♣ 4♣ 5♣ 6♣ 2♠');
    expect(
      aplicar(estado, 'a', {
        tipo: 'bajarse',
        grupos: [
          { cartaIds: ids(estado, 'a', 0, 1, 2) },
          { cartaIds: ids(estado, 'a', 3, 4, 5, 6) },
        ],
      }),
    ).toEqual({ ok: false, error: 'CONTRATO_INCOMPLETO' });
  });

  it('tres tríos en la ronda 1 son más que el contrato', () => {
    const estado = listaParaJugar('7♠ 7♥ 7♦ K♣ K♦ K♠ 2♠ 2♥ 2♦ 9♠');
    expect(
      aplicar(estado, 'a', {
        tipo: 'bajarse',
        grupos: [
          { cartaIds: ids(estado, 'a', 0, 1, 2) },
          { cartaIds: ids(estado, 'a', 3, 4, 5) },
          { cartaIds: ids(estado, 'a', 6, 7, 8) },
        ],
      }),
    ).toEqual({ ok: false, error: 'CONTRATO_INCOMPLETO' });
  });

  it('dos escalas del mismo palo que se tocan cumplen la ronda 3', () => {
    const estado = listaParaJugar('3♥ 4♥ 5♥ 6♥ 7♥ 8♥ 9♥ 10♥ 2♠', { ronda: 3 });
    const { estado: despues } = aplicado(estado, 'a', {
      tipo: 'bajarse',
      grupos: [
        { cartaIds: ids(estado, 'a', 0, 1, 2, 3) },
        { cartaIds: ids(estado, 'a', 4, 5, 6, 7) },
      ],
    });
    expect(despues.juegos.map((j) => j.tipo)).toEqual(['escala', 'escala']);
  });

  it('respeta la punta elegida para el comodín', () => {
    const estado = listaParaJugar('🃏 5♥ 6♥ 7♥ 9♠ 9♥ 9♦ 2♠', { ronda: 2 });
    const { estado: despues } = aplicado(estado, 'a', {
      tipo: 'bajarse',
      grupos: [
        { cartaIds: ids(estado, 'a', 0, 1, 2, 3), punta: 'abajo' },
        { cartaIds: ids(estado, 'a', 4, 5, 6) },
      ],
    });
    expect(despues.juegos[0]).toMatchObject({ tipo: 'escala', inicio: 4 });
  });

  it('rechaza grupos que no forman combinación', () => {
    const estado = listaParaJugar(dosTrios);
    expect(
      aplicar(estado, 'a', {
        tipo: 'bajarse',
        grupos: [{ cartaIds: ids(estado, 'a', 0, 1, 6) }, { cartaIds: ids(estado, 'a', 3, 4, 5) }],
      }),
    ).toEqual({ ok: false, error: 'COMBINACION_INVALIDA' });
  });

  it('rechaza cartas repetidas entre grupos o ajenas', () => {
    const estado = listaParaJugar(dosTrios);
    expect(
      aplicar(estado, 'a', {
        tipo: 'bajarse',
        grupos: [{ cartaIds: ids(estado, 'a', 0, 1, 2) }, { cartaIds: ids(estado, 'a', 0, 4, 5) }],
      }),
    ).toEqual({ ok: false, error: 'CARTA_NO_ESTA_EN_MANO' });
    expect(
      aplicar(estado, 'a', {
        tipo: 'bajarse',
        grupos: [{ cartaIds: ['x', 'y', 'z'] }, { cartaIds: ids(estado, 'a', 3, 4, 5) }],
      }),
    ).toEqual({ ok: false, error: 'CARTA_NO_ESTA_EN_MANO' });
  });

  it('no se baja dos veces en la misma ronda', () => {
    const estado = estadoDePrueba(
      { a: dosTrios },
      { paso: 'jugar' },
      { a: { turnos: 2, bajado: true } },
    );
    expect(aplicar(estado, 'a', { tipo: 'bajarse', grupos: [] })).toEqual({
      ok: false,
      error: 'YA_TE_BAJASTE',
    });
  });

  it('quien se baja y bota su última carta en el mismo turno termina la ronda', () => {
    const estado = listaParaJugar(dosTrios);
    const { estado: bajado } = aplicado(estado, 'a', {
      tipo: 'bajarse',
      grupos: [{ cartaIds: ids(estado, 'a', 0, 1, 2) }, { cartaIds: ids(estado, 'a', 3, 4, 5) }],
    });
    const { estado: despues } = aplicado(bajado, 'a', {
      tipo: 'botar',
      cartaId: ids(estado, 'a', 6)[0] ?? '',
    });
    expect(despues.fase.tipo).toBe('ronda_terminada');
  });
});

describe('acomodar', () => {
  const trioDeSiete = juego('7♠ 7♥ 7♦', 'trio-b');

  it('en el mismo turno en que se bajó se rechaza', () => {
    const estado = estadoDePrueba(
      { a: '7♣ 2♠' },
      { paso: 'jugar', juegos: [trioDeSiete], bajoEsteTurno: true },
      { a: { bajado: true, turnos: 1 } },
    );
    expect(
      aplicar(estado, 'a', {
        tipo: 'acomodar',
        cartaId: ids(estado, 'a', 0)[0] ?? '',
        juegoId: 'trio-b',
      }),
    ).toEqual({ ok: false, error: 'RECIEN_BAJADO' });
  });

  it('sin haberse bajado se rechaza', () => {
    const estado = listaParaJugar('7♣ 2♠', { juegos: [trioDeSiete] });
    expect(
      aplicar(estado, 'a', {
        tipo: 'acomodar',
        cartaId: ids(estado, 'a', 0)[0] ?? '',
        juegoId: 'trio-b',
      }),
    ).toEqual({ ok: false, error: 'NO_TE_HAS_BAJADO' });
  });

  function bajadaAntes(manoAna: string, juegos: Juego[]): Estado {
    return estadoDePrueba(
      { a: manoAna },
      { paso: 'jugar', juegos },
      { a: { bajado: true, turnos: 3 } },
    );
  }

  it('un 7♣ en el trío de 7 de otro jugador lo deja con 4 cartas', () => {
    const estado = bajadaAntes('7♣ 2♠', [trioDeSiete]);
    const [siete] = mano(estado, 'a');
    const { estado: despues, eventos } = aplicado(estado, 'a', {
      tipo: 'acomodar',
      cartaId: siete?.id ?? '',
      juegoId: 'trio-b',
    });

    expect(despues.juegos[0]?.cartas).toHaveLength(4);
    expect(despues.juegos[0]?.jugadorId).toBe('b');
    expect(mano(despues, 'a')).toHaveLength(1);
    expect(despues).toMatchObject({ turno: 0, paso: 'jugar' });
    expect(eventos).toEqual([{ tipo: 'acomodo', jugadorId: 'a', carta: siete, juegoId: 'trio-b' }]);
  });

  it('se pueden acomodar varias cartas en el mismo turno, en cualquier punta', () => {
    const estado = bajadaAntes('4♣ 9♣ 2♠', [juego('5♣ 6♣ 7♣ 8♣', 'escala-c', 'c')]);
    const primera = aplicado(estado, 'a', {
      tipo: 'acomodar',
      cartaId: ids(estado, 'a', 0)[0] ?? '',
      juegoId: 'escala-c',
      punta: 'abajo',
    });
    const segunda = aplicado(primera.estado, 'a', {
      tipo: 'acomodar',
      cartaId: ids(estado, 'a', 1)[0] ?? '',
      juegoId: 'escala-c',
      punta: 'arriba',
    });
    expect(segunda.estado.juegos[0]).toMatchObject({ inicio: 4 });
    expect(segunda.estado.juegos[0]?.cartas).toHaveLength(6);
  });

  it('rechaza una carta que no cabe o un juego que no existe', () => {
    const estado = bajadaAntes('8♣ 2♠', [trioDeSiete]);
    const cartaId = ids(estado, 'a', 0)[0] ?? '';
    expect(aplicar(estado, 'a', { tipo: 'acomodar', cartaId, juegoId: 'trio-b' })).toEqual({
      ok: false,
      error: 'NO_CABE',
    });
    expect(aplicar(estado, 'a', { tipo: 'acomodar', cartaId, juegoId: 'otro' })).toEqual({
      ok: false,
      error: 'JUEGO_NO_EXISTE',
    });
  });

  it('acomodar la última carta termina la ronda sin botar', () => {
    const estado = bajadaAntes('7♣', [trioDeSiete]);
    const { estado: despues, eventos } = aplicado(estado, 'a', {
      tipo: 'acomodar',
      cartaId: ids(estado, 'a', 0)[0] ?? '',
      juegoId: 'trio-b',
    });
    expect(despues.fase).toEqual({ tipo: 'ronda_terminada', ganadorId: 'a' });
    expect(eventos.map((e) => e.tipo)).toEqual(['acomodo', 'fin_ronda']);
  });
});

describe('fin de ronda y de partida', () => {
  it('quien sale suma 0 y los demás suman su mano: As 20 y comodín 30', () => {
    const estado = estadoDePrueba(
      { a: '5♠', b: 'A♥', c: '🃏 K♠ 2♦' },
      { paso: 'jugar' },
      { a: { bajado: true, turnos: 3 } },
    );
    const { estado: despues, eventos } = aplicado(estado, 'a', {
      tipo: 'botar',
      cartaId: ids(estado, 'a', 0)[0] ?? '',
    });

    const resultado = {
      ronda: 1,
      ganadorId: 'a',
      puntos: [
        { jugadorId: 'a', puntos: 0 },
        { jugadorId: 'b', puntos: 20 },
        { jugadorId: 'c', puntos: 42 },
      ],
    };
    expect(eventos).toEqual([
      { tipo: 'boto', jugadorId: 'a', carta: estado.jugadores[0]?.mano[0] },
      { tipo: 'fin_ronda', resultado },
    ]);
    expect(despues.resultados).toEqual([resultado]);
    expect(despues.jugadores.map((j) => [j.puntos, j.rondasGanadas])).toEqual([
      [0, 1],
      [20, 0],
      [42, 0],
    ]);
  });

  it('si el mazo se acaba tras rebarajar dos veces, la ronda se cierra sin ganador', () => {
    const estado = estadoDePrueba(
      { a: '7♠ 8♥', b: 'A♥', c: '🃏 2♦' },
      { paso: 'jugar', mazo: [], rebarajadas: 2 },
      { a: { turnos: 1 } },
    );
    const { estado: despues, eventos } = aplicado(estado, 'a', {
      tipo: 'botar',
      cartaId: ids(estado, 'a', 0)[0] ?? '',
    });

    expect(despues.fase).toEqual({ tipo: 'ronda_terminada', ganadorId: null });
    expect(eventos.at(-1)).toEqual({
      tipo: 'fin_ronda',
      resultado: {
        ronda: 1,
        ganadorId: null,
        puntos: [
          { jugadorId: 'a', puntos: 8 },
          { jugadorId: 'b', puntos: 20 },
          { jugadorId: 'c', puntos: 32 },
        ],
      },
    });
    expect(despues.jugadores.every((j) => j.rondasGanadas === 0)).toBe(true);
  });

  it('con el mazo vacío pero rebarajadas disponibles, el turno sigue normal', () => {
    const estado = estadoDePrueba(
      { a: '7♠ 8♥' },
      { paso: 'jugar', mazo: [], rebarajadas: 1 },
      { a: { turnos: 1 } },
    );
    const { estado: despues } = aplicado(estado, 'a', {
      tipo: 'botar',
      cartaId: ids(estado, 'a', 0)[0] ?? '',
    });
    expect(despues.fase.tipo).toBe('jugando');
  });

  it('cuenta las rebarajadas de la ronda', () => {
    const { estado } = aplicado(estadoDePrueba({}, { mazo: [], pozo: cartas('2♠ 3♠') }), 'a', {
      tipo: 'robar_mazo',
    });
    expect(estado.rebarajadas).toBe(1);
  });

  it('en la ronda 8, quien se baja con la escala sucia de 13 cartas sale y gana la ronda', () => {
    const estado = listaParaJugar('A♠ 2♥ 3♦ 4♣ 5♠ 6♥ 7♦ 8♣ 9♠ 10♥ J♦ Q♣ K♠', { ronda: 8 });
    const { estado: despues, eventos } = aplicado(estado, 'a', {
      tipo: 'bajarse',
      grupos: [{ cartaIds: ids(estado, 'a', ...Array.from({ length: 13 }, (_, i) => i)) }],
    });

    expect(despues.juegos[0]).toMatchObject({ tipo: 'larga', larga: 'sucia', jugadorId: 'a' });
    expect(despues.fase).toEqual({ tipo: 'ronda_terminada', ganadorId: 'a' });
    expect(eventos.map((e) => e.tipo)).toEqual(['bajo', 'fin_ronda']);
  });

  it('en la ronda 9 la escala sucia no sirve: hace falta la real', () => {
    const estado = listaParaJugar('A♠ 2♥ 3♦ 4♣ 5♠ 6♥ 7♦ 8♣ 9♠ 10♥ J♦ Q♣ K♠', { ronda: 9 });
    expect(
      aplicar(estado, 'a', {
        tipo: 'bajarse',
        grupos: [{ cartaIds: ids(estado, 'a', ...Array.from({ length: 13 }, (_, i) => i)) }],
      }),
    ).toEqual({ ok: false, error: 'COMBINACION_INVALIDA' });
  });

  it('en las rondas de escala de 13 se reparte sin comodines', () => {
    const tras = (ronda: number) =>
      aplicado(
        estadoDePrueba({}, { ronda, fase: { tipo: 'ronda_terminada', ganadorId: 'a' } }),
        'a',
        { tipo: 'siguiente_ronda' },
      ).estado;
    const comodines = (estado: Estado) =>
      [...estado.mazo, ...estado.pozo, ...estado.jugadores.flatMap((j) => j.mano)].filter(
        (c) => c.tipo === 'comodin',
      ).length;

    expect(comodines(tras(6))).toBe(4);
    expect(comodines(tras(7))).toBe(0);
    expect(comodines(tras(8))).toBe(0);
  });

  it('entre rondas solo se acepta repartir la siguiente', () => {
    const estado = estadoDePrueba({}, { fase: { tipo: 'ronda_terminada', ganadorId: 'a' } });
    expect(aplicar(estado, 'a', { tipo: 'robar_mazo' })).toEqual({
      ok: false,
      error: 'FASE_INVALIDA',
    });

    const { estado: despues, eventos } = aplicado(estado, 'c', { tipo: 'siguiente_ronda' });
    expect(despues).toMatchObject({ ronda: 2, turno: 1, fase: { tipo: 'jugando' }, juegos: [] });
    expect(
      despues.jugadores.every((j) => j.mano.length === 12 && !j.bajado && j.turnos === 0),
    ).toBe(true);
    expect(eventos).toEqual([
      { tipo: 'nueva_ronda', ronda: 2 },
      { tipo: 'turno', jugadorId: 'b' },
    ]);
  });

  it('durante la ronda no se puede repartir la siguiente', () => {
    expect(aplicar(estadoDePrueba(), 'a', { tipo: 'siguiente_ronda' })).toEqual({
      ok: false,
      error: 'FASE_INVALIDA',
    });
  });

  it('tras la ronda 9 termina la partida y gana quien tiene menos puntos', () => {
    const estado = estadoDePrueba(
      { a: '5♠', b: '2♥', c: '3♦' },
      { paso: 'jugar', ronda: 9 },
      { a: { bajado: true, turnos: 3, puntos: 100 }, b: { puntos: 40 }, c: { puntos: 60 } },
    );
    const { estado: despues, eventos } = aplicado(estado, 'a', {
      tipo: 'botar',
      cartaId: ids(estado, 'a', 0)[0] ?? '',
    });

    expect(despues.fase).toEqual({ tipo: 'terminada', ganadorId: 'b' });
    expect(eventos.at(-1)).toEqual({ tipo: 'fin_partida', ganadorId: 'b' });
  });

  it('sin la ronda de 3 escalas, la partida termina tras la ronda 8, la escala real', () => {
    const estado = estadoDePrueba(
      { a: '5♠', b: '2♥', c: '3♦' },
      { paso: 'jugar', ronda: 8, contratos: contratosDePartida(false) },
      { a: { bajado: true, turnos: 3, puntos: 100 }, b: { puntos: 40 }, c: { puntos: 60 } },
    );
    const { estado: despues } = aplicado(estado, 'a', {
      tipo: 'botar',
      cartaId: ids(estado, 'a', 0)[0] ?? '',
    });

    expect(despues.fase).toEqual({ tipo: 'terminada', ganadorId: 'b' });
  });

  it('en empate de puntos gana quien ganó más rondas', () => {
    const estado = estadoDePrueba(
      { a: '5♠', b: '2♥', c: '2♦' },
      { paso: 'jugar', ronda: 9 },
      {
        a: { bajado: true, turnos: 3, puntos: 100 },
        b: { puntos: 40, rondasGanadas: 1 },
        c: { puntos: 40, rondasGanadas: 3 },
      },
    );
    const { estado: despues } = aplicado(estado, 'a', {
      tipo: 'botar',
      cartaId: ids(estado, 'a', 0)[0] ?? '',
    });
    expect(despues.fase).toEqual({ tipo: 'terminada', ganadorId: 'c' });
  });
});

it('carta() da ids distintos aunque se repita la carta', () => {
  expect(carta('7♠').id).not.toBe(carta('7♠').id);
});
