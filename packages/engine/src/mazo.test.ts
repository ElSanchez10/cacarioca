import { describe, expect, it } from 'vitest';
import { barajasPara, crearMazo } from './mazo.js';

describe('crearMazo', () => {
  it('arma 108 cartas con 2 barajas y 162 con 3', () => {
    expect(crearMazo(2)).toHaveLength(108);
    expect(crearMazo(3)).toHaveLength(162);
    expect(crearMazo(2, false)).toHaveLength(104);
    expect(crearMazo(3, false).some((c) => c.tipo === 'comodin')).toBe(false);
  });

  it('incluye 2 comodines por baraja', () => {
    expect(crearMazo(2).filter((c) => c.tipo === 'comodin')).toHaveLength(4);
    expect(crearMazo(3).filter((c) => c.tipo === 'comodin')).toHaveLength(6);
  });

  it('repite cada carta una vez por baraja', () => {
    const asesDeCorazones = crearMazo(3).filter(
      (c) => c.tipo === 'normal' && c.palo === 'corazones' && c.numero === 1,
    );
    expect(asesDeCorazones).toHaveLength(3);
  });

  it('da ids únicos aunque la carta se repita', () => {
    const mazo = crearMazo(3);
    expect(new Set(mazo.map((c) => c.id)).size).toBe(mazo.length);
  });

  it('siempre en el mismo orden', () => {
    expect(crearMazo(2)).toEqual(crearMazo(2));
  });
});

describe('barajasPara', () => {
  it.each([
    [2, 2],
    [4, 2],
    [5, 3],
    [6, 3],
  ])('con %i jugadores usa %i barajas', (jugadores, barajas) => {
    expect(barajasPara(jugadores)).toBe(barajas);
  });
});
