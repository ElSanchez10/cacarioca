import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  avanzar,
  dondeCaben,
  extender,
  formarCombinacion,
  formarEscala,
  formarLarga,
  formarTrio,
  numerosDe,
} from './combinaciones.js';
import { carta, cartas } from './cartas.prueba.js';
import type { Carta, Combinacion, Juego, Numero, Palo } from './tipos.js';

function escala(texto: string, punta?: 'abajo' | 'arriba'): Combinacion {
  const resultado = formarEscala(cartas(texto), punta);
  if (!resultado) throw new Error(`No es escala: ${texto}`);
  return resultado;
}

function juego(combinacion: Combinacion, id: string): Juego {
  return { ...combinacion, id, jugadorId: 'j1' };
}

describe('formarTrio', () => {
  it('acepta tres cartas del mismo número aunque se repita el palo', () => {
    expect(formarTrio(cartas('7♠ 7♥ 7♥'))).toMatchObject({ tipo: 'trio', numero: 7 });
  });

  it('acepta más de tres cartas y un comodín', () => {
    expect(formarTrio(cartas('K♠ K♥ K♦ 🃏'))?.cartas).toHaveLength(4);
    expect(formarTrio(cartas('2♣ 🃏 2♦'))).toMatchObject({ numero: 2 });
  });

  it.each([
    ['menos de tres cartas', '7♠ 7♥'],
    ['números distintos', '7♠ 7♥ 8♥'],
    ['dos comodines', '7♠ 🃏 🃏'],
  ])('rechaza %s', (_caso, texto) => {
    expect(formarTrio(cartas(texto))).toBeNull();
  });
});

describe('formarEscala', () => {
  it('ordena las cartas aunque lleguen desordenadas', () => {
    const resultado = escala('6♥ 4♥ 7♥ 5♥');
    expect(resultado).toMatchObject({ tipo: 'escala', palo: 'corazones', inicio: 4 });
    expect(numerosDe(resultado)).toEqual([4, 5, 6, 7]);
  });

  it('da la vuelta por el As: Q K A 2', () => {
    const resultado = escala('Q♥ K♥ A♥ 2♥');
    expect(resultado).toMatchObject({ inicio: 12 });
    expect(numerosDe(resultado)).toEqual([12, 13, 1, 2]);
  });

  it('pone el comodín en el hueco', () => {
    const resultado = escala('4♥ 🃏 6♥ 7♥');
    expect(numerosDe(resultado)).toEqual([4, 5, 6, 7]);
    expect(resultado.cartas[1]?.tipo).toBe('comodin');
  });

  it('con el comodín en una punta, vale el número de arriba salvo que se pida abajo', () => {
    expect(numerosDe(escala('🃏 5♥ 6♥ 7♥'))).toEqual([5, 6, 7, 8]);
    expect(escala('🃏 5♥ 6♥ 7♥').cartas[3]?.tipo).toBe('comodin');
    expect(numerosDe(escala('🃏 5♥ 6♥ 7♥', 'abajo'))).toEqual([4, 5, 6, 7]);
    expect(escala('🃏 5♥ 6♥ 7♥', 'abajo').cartas[0]?.tipo).toBe('comodin');
  });

  it('acepta las 13 cartas de un palo', () => {
    const trece = escala('A♠ 2♠ 3♠ 4♠ 5♠ 6♠ 7♠ 8♠ 9♠ 10♠ J♠ Q♠ K♠');
    expect(trece.cartas).toHaveLength(13);
  });

  it('acepta 12 cartas y un comodín', () => {
    const resultado = escala('A♠ 2♠ 3♠ 4♠ 5♠ 🃏 7♠ 8♠ 9♠ 10♠ J♠ Q♠ K♠');
    const posicion = resultado.cartas.findIndex((c) => c.tipo === 'comodin');
    expect(numerosDe(resultado)[posicion]).toBe(6);
  });

  it.each([
    ['dos comodines', '4♥ 🃏 🃏 7♥'],
    ['palos distintos', '4♥ 5♥ 6♥ 7♠'],
    ['menos de cuatro cartas', '4♥ 5♥ 6♥'],
    ['números repetidos', '4♥ 5♥ 5♥ 6♥'],
    ['un hueco sin comodín', '4♥ 5♥ 7♥ 8♥'],
    ['dos huecos con un comodín', '4♥ 🃏 7♥ 9♥'],
    ['más de 13 cartas', 'A♠ 2♠ 3♠ 4♠ 5♠ 6♠ 7♠ 8♠ 9♠ 10♠ J♠ Q♠ K♠ 🃏'],
  ])('rechaza %s', (_caso, texto) => {
    expect(formarEscala(cartas(texto))).toBeNull();
  });
});

describe('formarCombinacion', () => {
  it('reconoce tríos y escalas', () => {
    expect(formarCombinacion(cartas('9♠ 9♥ 9♦'))?.tipo).toBe('trio');
    expect(formarCombinacion(cartas('9♠ 10♠ J♠ Q♠'))?.tipo).toBe('escala');
    expect(formarCombinacion(cartas('9♠ 10♥ J♠ Q♠'))).toBeNull();
  });
});

describe('extender', () => {
  it('un trío acepta otra carta de su número y un solo comodín', () => {
    const trio = formarTrio(cartas('7♠ 7♥ 7♦'));
    if (!trio) throw new Error('trío inválido');

    expect(extender(trio, carta('7♣'))?.cartas).toHaveLength(4);
    expect(extender(trio, carta('8♣'))).toBeNull();
    const conComodin = extender(trio, carta('🃏'));
    expect(conComodin?.cartas).toHaveLength(4);
    if (!conComodin) throw new Error('no aceptó el comodín');
    expect(extender(conComodin, carta('🃏'))).toBeNull();
  });

  it('10 J Q K acepta A arriba y 9 abajo; con el A, acepta 2', () => {
    const base = escala('10♥ J♥ Q♥ K♥');

    expect(extender(base, carta('9♥'), 'abajo')).toMatchObject({ inicio: 9 });
    expect(extender(base, carta('A♥'), 'abajo')).toBeNull();
    const conAs = extender(base, carta('A♥'), 'arriba');
    if (!conAs) throw new Error('no aceptó el As');
    expect(numerosDe(conAs)).toEqual([10, 11, 12, 13, 1]);
    expect(numerosDe(extender(conAs, carta('2♥')) ?? conAs)).toEqual([10, 11, 12, 13, 1, 2]);
  });

  it('rechaza otro palo', () => {
    expect(extender(escala('10♥ J♥ Q♥ K♥'), carta('9♠'), 'abajo')).toBeNull();
  });

  it('una escala de 13 cartas no acepta ninguna más', () => {
    const trece = escala('A♠ 2♠ 3♠ 4♠ 5♠ 6♠ 7♠ 8♠ 9♠ 10♠ J♠ Q♠ K♠');
    for (const texto of ['A♠', 'K♠', '🃏']) {
      expect(extender(trece, carta(texto), 'arriba')).toBeNull();
      expect(extender(trece, carta(texto), 'abajo')).toBeNull();
    }
  });

  it('una escala con comodín no acepta otro comodín ni la carta que ocupa el comodín', () => {
    const conComodin = escala('4♥ 🃏 6♥ 7♥');
    expect(extender(conComodin, carta('🃏'))).toBeNull();
    expect(extender(conComodin, carta('5♥'), 'abajo')).toBeNull();
    expect(extender(conComodin, carta('5♥'), 'arriba')).toBeNull();
  });

  it('un comodín agregado conserva el número de la punta', () => {
    const resultado = extender(escala('4♥ 5♥ 6♥ 7♥'), carta('🃏'), 'abajo');
    if (!resultado) throw new Error('no aceptó el comodín');
    expect(numerosDe(resultado)).toEqual([3, 4, 5, 6, 7]);
    expect(extender(resultado, carta('2♥'), 'abajo')).toMatchObject({ inicio: 2 });
  });
});

describe('dondeCaben', () => {
  it('lista cada juego y punta donde cabe cada carta', () => {
    const juegos = [
      juego(formarTrio(cartas('7♠ 7♥ 7♦')) as Combinacion, 'trio'),
      juego(escala('5♣ 6♣ 7♣ 8♣'), 'escala'),
    ];
    const mano = cartas('7♣ 4♣ 🃏 K♦');
    const [siete, cuatro, comodin] = mano;

    expect(dondeCaben(juegos, mano)).toEqual([
      { cartaId: siete?.id, juegoId: 'trio', punta: null },
      { cartaId: cuatro?.id, juegoId: 'escala', punta: 'abajo' },
      { cartaId: comodin?.id, juegoId: 'trio', punta: null },
      { cartaId: comodin?.id, juegoId: 'escala', punta: 'abajo' },
      { cartaId: comodin?.id, juegoId: 'escala', punta: 'arriba' },
    ]);
  });
});

describe('propiedades', () => {
  const cartaAlAzar = fc.oneof(
    { weight: 1, arbitrary: fc.constant<Omit<Carta, 'id'>>({ tipo: 'comodin' }) },
    {
      weight: 12,
      arbitrary: fc.record({
        tipo: fc.constant('normal' as const),
        palo: fc.constantFrom<Palo>('picas', 'corazones'),
        numero: fc.integer({ min: 1, max: 13 }).map((n) => n as Numero),
      }),
    },
  );
  const manoAlAzar = fc
    .array(cartaAlAzar, { minLength: 3, maxLength: 14 })
    .map((lista) => lista.map((c, i) => ({ ...c, id: `p${i}` }) as Carta));

  it('toda escala válida es del mismo palo, sin repetir y seguida módulo 13', () => {
    fc.assert(
      fc.property(manoAlAzar, fc.constantFrom('abajo', 'arriba' as const), (mano, punta) => {
        const resultado = formarEscala(mano, punta);
        if (!resultado || resultado.tipo !== 'escala') return;
        const numeros = numerosDe(resultado);

        expect(new Set(numeros).size).toBe(numeros.length);
        numeros.forEach((n, i) => expect(n).toBe(avanzar(resultado.inicio, i)));
        resultado.cartas.forEach((c, i) => {
          if (c.tipo === 'normal')
            expect(c).toMatchObject({ palo: resultado.palo, numero: numeros[i] });
        });
        expect([...resultado.cartas].map((c) => c.id).sort()).toEqual(mano.map((c) => c.id).sort());
      }),
    );
  });

  it('todo trío válido tiene sus cartas normales del mismo número', () => {
    fc.assert(
      fc.property(manoAlAzar, (mano) => {
        const resultado = formarTrio(mano);
        if (!resultado || resultado.tipo !== 'trio') return;
        for (const c of resultado.cartas) {
          if (c.tipo === 'normal') expect(c.numero).toBe(resultado.numero);
        }
      }),
    );
  });

  it('toda escala seguida, desordenada y con a lo más un comodín, se reconoce', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 13 }),
        fc.integer({ min: 4, max: 13 }),
        fc.option(fc.nat(12), { nil: null }),
        fc.nat(),
        (inicio, largo, comodin, orden) => {
          const lista: Carta[] = Array.from({ length: largo }, (_, i) =>
            comodin !== null && comodin % largo === i
              ? { id: `e${i}`, tipo: 'comodin' }
              : {
                  id: `e${i}`,
                  tipo: 'normal',
                  palo: 'treboles',
                  numero: avanzar(inicio as Numero, i),
                },
          );
          const rotada = [...lista.slice(orden % largo), ...lista.slice(0, orden % largo)];
          expect(formarEscala(rotada)).not.toBeNull();
        },
      ),
    );
  });
});

describe('formarLarga', () => {
  const sucia = 'A♠ 2♥ 3♦ 4♣ 5♠ 6♥ 7♦ 8♣ 9♠ 10♥ J♦ Q♣ K♠';
  const real = 'K♥ Q♥ J♥ 10♥ 9♥ 8♥ 7♥ 6♥ 5♥ 4♥ 3♥ 2♥ A♥';

  it('la escala sucia va del As a la K con palos mezclados y sin comodines', () => {
    const resultado = formarLarga(cartas('K♠ Q♣ J♦ 10♥ 9♠ 8♣ 7♦ 6♥ 5♠ 4♣ 3♦ 2♥ A♠'), 'sucia');
    expect(resultado).toMatchObject({ tipo: 'larga', larga: 'sucia' });
    expect(resultado && numerosDe(resultado)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
    expect(resultado?.cartas.map((c) => (c.tipo === 'normal' ? c.numero : 0))).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13,
    ]);
    expect(formarLarga(cartas(sucia.replace('7♦', '🃏')), 'sucia')).toBeNull();
  });

  it('la escala real es de un solo palo y sin comodines, aunque llegue desordenada', () => {
    const resultado = formarLarga(cartas(real), 'real');
    expect(resultado?.cartas.map((c) => (c.tipo === 'normal' ? c.numero : 0))).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13,
    ]);
    expect(formarLarga(cartas(sucia), 'real')).toBeNull();
    expect(formarLarga(cartas(real.replace('7♥', '🃏')), 'real')).toBeNull();
  });

  it.each([
    ['menos de 13 cartas', 'A♠ 2♥ 3♦ 4♣ 5♠ 6♥ 7♦ 8♣ 9♠ 10♥ J♦ Q♣'],
    ['un número repetido', 'A♠ A♥ 3♦ 4♣ 5♠ 6♥ 7♦ 8♣ 9♠ 10♥ J♦ Q♣ K♠'],
  ])('rechaza %s', (_caso, texto) => {
    expect(formarLarga(cartas(texto), 'sucia')).toBeNull();
  });

  it('una escala larga bajada no acepta más cartas', () => {
    const larga = formarLarga(cartas(sucia), 'sucia');
    if (!larga) throw new Error('escala inválida');
    expect(extender(larga, carta('🃏'))).toBeNull();
    expect(extender(larga, carta('7♠'), 'abajo')).toBeNull();
  });
});
