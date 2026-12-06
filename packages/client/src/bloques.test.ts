import type { Carta } from '@cacarioca/shared';
import { describe, expect, it } from 'vitest';
import {
  bloqueListo,
  bloquesPara,
  cartasDelBloque,
  devolver,
  gruposDe,
  llenarConBajada,
  nombreBloque,
  poner,
  vaciar,
} from './bloques.js';

function normal(palo: 'picas' | 'corazones' | 'diamantes', numero: number): Carta {
  return { id: `${palo}-${numero}`, tipo: 'normal', palo, numero } as Carta;
}

const cartas = [
  normal('picas', 7),
  normal('corazones', 7),
  normal('diamantes', 7),
  normal('picas', 8),
  normal('corazones', 3),
  normal('corazones', 5),
  normal('corazones', 4),
  { id: 'comodin-1', tipo: 'comodin' } as Carta,
];
const porId = new Map(cartas.map((c) => [c.id, c]));

describe('bloques', () => {
  it('crea un bloque por cada trío y escala del contrato, con su nombre', () => {
    const bloques = bloquesPara({ trios: 1, escalas: 2 });
    expect(bloques.map((b) => b.tipo)).toEqual(['trio', 'escala', 'escala']);
    expect(bloques.map((_, i) => nombreBloque(bloques, i))).toEqual([
      'Trío 1',
      'Escala 1',
      'Escala 2',
    ]);
  });

  it('un trío está listo con tres del mismo número y no con números distintos', () => {
    expect(
      bloqueListo({ tipo: 'trio', cartaIds: ['picas-7', 'corazones-7', 'diamantes-7'] }, porId),
    ).toBe(true);
    expect(
      bloqueListo({ tipo: 'trio', cartaIds: ['picas-7', 'corazones-7', 'picas-8'] }, porId),
    ).toBe(false);
    expect(bloqueListo({ tipo: 'trio', cartaIds: [] }, porId)).toBe(false);
  });

  it('un bloque con más cartas de las que lleva al bajarse no está listo', () => {
    expect(
      bloqueListo(
        { tipo: 'trio', cartaIds: ['picas-7', 'corazones-7', 'diamantes-7', 'comodin-1'] },
        porId,
      ),
    ).toBe(false);
  });

  it('una escala está lista solo en un bloque de escala, y se muestra en orden', () => {
    const escala = {
      tipo: 'escala' as const,
      cartaIds: ['corazones-5', 'comodin-1', 'corazones-3', 'corazones-4'],
    };
    expect(bloqueListo(escala, porId)).toBe(true);
    expect(bloqueListo({ ...escala, tipo: 'trio' }, porId)).toBe(false);
    expect(cartasDelBloque(escala, porId).map((c) => c.id)).toEqual([
      'corazones-3',
      'corazones-4',
      'corazones-5',
      'comodin-1',
    ]);
    expect(cartasDelBloque({ ...escala, punta: 'abajo' }, porId)[0]?.id).toBe('comodin-1');
  });

  it('una escala a medio armar se muestra ordenada, también si da la vuelta por el As', () => {
    const extra = [normal('corazones', 12), normal('corazones', 13), normal('corazones', 1)];
    const conExtra = new Map([...porId, ...extra.map((c) => [c.id, c] as const)]);
    const orden = (tipo: 'escala' | 'larga', cartaIds: string[]) =>
      cartasDelBloque({ tipo, cartaIds }, conExtra).map((c) => c.id);

    expect(orden('escala', ['corazones-5', 'corazones-3'])).toEqual(['corazones-3', 'corazones-5']);
    expect(orden('escala', ['comodin-1', 'corazones-5', 'corazones-3'])).toEqual([
      'corazones-3',
      'comodin-1',
      'corazones-5',
    ]);
    expect(orden('escala', ['corazones-1', 'corazones-12', 'corazones-13'])).toEqual([
      'corazones-12',
      'corazones-13',
      'corazones-1',
    ]);
    expect(orden('larga', ['corazones-13', 'picas-7', 'corazones-1', 'corazones-3'])).toEqual([
      'corazones-1',
      'corazones-3',
      'picas-7',
      'corazones-13',
    ]);
  });

  it('poner mueve cartas entre bloques y devolver las saca', () => {
    let bloques = bloquesPara({ trios: 2, escalas: 0 });
    bloques = poner(bloques, 0, ['picas-7', 'corazones-7']);
    bloques = poner(bloques, 1, ['corazones-7']);
    expect(bloques.map((b) => b.cartaIds)).toEqual([['picas-7'], ['corazones-7']]);
    expect(devolver(bloques, 'picas-7').map((b) => b.cartaIds)).toEqual([[], ['corazones-7']]);
  });

  it('vaciar devuelve todas las cartas de un bloque y olvida la punta del comodín', () => {
    const bloques = [
      { tipo: 'escala' as const, cartaIds: ['corazones-3', 'comodin-1'], punta: 'abajo' as const },
      { tipo: 'trio' as const, cartaIds: ['picas-7'] },
    ];
    expect(vaciar(bloques, 0)).toEqual([
      { tipo: 'escala', cartaIds: [] },
      { tipo: 'trio', cartaIds: ['picas-7'] },
    ]);
  });

  it('llena los bloques con la bajada del motor según el tipo de cada grupo', () => {
    const bloques = llenarConBajada(
      { trios: 1, escalas: 1 },
      [
        { cartaIds: ['corazones-3', 'corazones-4', 'corazones-5', 'comodin-1'] },
        { cartaIds: ['picas-7', 'corazones-7', 'diamantes-7'] },
      ],
      porId,
    );
    expect(bloques.map((b) => [b.tipo, b.cartaIds.length])).toEqual([
      ['trio', 3],
      ['escala', 4],
    ]);
    expect(gruposDe([{ ...bloques[1]!, punta: 'abajo' }])).toEqual([
      { cartaIds: bloques[1]!.cartaIds, punta: 'abajo' },
    ]);
  });
});

describe('bloques de escala larga', () => {
  const trece = Array.from({ length: 13 }, (_, i) => normal(i % 2 ? 'picas' : 'corazones', i + 1));
  const deTrece = new Map(trece.map((c) => [c.id, c]));

  it('la ronda de escala sucia tiene un solo bloque, que se marca listo con las 13', () => {
    const [bloque, ...otros] = bloquesPara({ trios: 0, escalas: 0, larga: 'sucia' });
    expect(otros).toEqual([]);
    expect(nombreBloque([bloque!], 0)).toBe('Escala sucia');
    expect(bloqueListo({ ...bloque!, cartaIds: trece.map((c) => c.id) }, deTrece)).toBe(true);
    expect(bloqueListo({ ...bloque!, cartaIds: trece.slice(1).map((c) => c.id) }, deTrece)).toBe(
      false,
    );
  });

  it('en la escala real los palos mezclados no sirven', () => {
    const [bloque] = bloquesPara({ trios: 0, escalas: 0, larga: 'real' });
    expect(nombreBloque([bloque!], 0)).toBe('Escala real');
    expect(bloqueListo({ ...bloque!, cartaIds: trece.map((c) => c.id) }, deTrece)).toBe(false);
  });
});
