import { describe, expect, it } from 'vitest';
import { accionAutomatica, cartaParaBotar } from './automatica.js';
import { cartas, estadoDePrueba } from './cartas.prueba.js';

describe('cartaParaBotar', () => {
  it('elige la carta que más puntos vale y nunca un comodín si hay otra', () => {
    const mano = cartas('🃏 5♠ A♥ K♣');
    expect(cartaParaBotar(mano)).toEqual(mano[2]);
    const sinAs = cartas('🃏 2♠ 9♦');
    expect(cartaParaBotar(sinAs)).toEqual(sinAs[2]);
  });

  it('bota un comodín solo si no queda otra cosa', () => {
    const mano = cartas('🃏');
    expect(cartaParaBotar(mano)).toEqual(mano[0]);
    expect(cartaParaBotar([])).toBeNull();
  });
});

describe('accionAutomatica', () => {
  it('al empezar el turno roba del mazo', () => {
    expect(accionAutomatica(estadoDePrueba())).toEqual({
      jugadorId: 'a',
      accion: { tipo: 'robar_mazo' },
    });
  });

  it('si el mazo no alcanza, roba del pozo', () => {
    expect(accionAutomatica(estadoDePrueba({}, { mazo: [], pozo: cartas('4♦') }))).toEqual({
      jugadorId: 'a',
      accion: { tipo: 'robar_pozo' },
    });
  });

  it('tras robar bota la carta que más vale, sin bajarse', () => {
    const estado = estadoDePrueba(
      { a: '7♠ 7♥ 7♦ K♣ K♦ K♠ 2♠' },
      { paso: 'jugar' },
      { a: { turnos: 1 } },
    );
    expect(accionAutomatica(estado)).toEqual({
      jugadorId: 'a',
      accion: { tipo: 'botar', cartaId: estado.jugadores[0]?.mano[3]?.id },
    });
  });

  it('entre rondas reparte la siguiente por quien la empieza', () => {
    expect(
      accionAutomatica(estadoDePrueba({}, { fase: { tipo: 'ronda_terminada', ganadorId: 'a' } })),
    ).toEqual({ jugadorId: 'b', accion: { tipo: 'siguiente_ronda' } });
  });

  it('en una partida terminada no hace nada', () => {
    expect(
      accionAutomatica(estadoDePrueba({}, { fase: { tipo: 'terminada', ganadorId: 'a' } })),
    ).toBeNull();
  });
});
