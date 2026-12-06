import { describe, expect, it } from 'vitest';
import { ESQUEMAS_EVENTOS } from './salas.js';

describe('esquemas de eventos de sala', () => {
  it('normaliza el nombre y el código', () => {
    expect(ESQUEMAS_EVENTOS['sala:crear'].parse([{ nombre: '  Ana  ' }])).toEqual([
      { nombre: 'Ana' },
    ]);
    expect(ESQUEMAS_EVENTOS['sala:unirse'].parse([{ codigo: ' abc23 ', nombre: 'Beto' }])).toEqual([
      { codigo: 'ABC23', nombre: 'Beto' },
    ]);
  });

  it('descarta propiedades que no son del contrato', () => {
    expect(ESQUEMAS_EVENTOS['sala:crear'].parse([{ nombre: 'Ana', token: 'x' }])).toEqual([
      { nombre: 'Ana' },
    ]);
  });

  it('rechaza nombres vacíos o de más de 16 caracteres', () => {
    expect(ESQUEMAS_EVENTOS['sala:crear'].safeParse([{ nombre: '   ' }]).success).toBe(false);
    expect(ESQUEMAS_EVENTOS['sala:crear'].safeParse([{ nombre: 'x'.repeat(16) }]).success).toBe(
      true,
    );
    expect(ESQUEMAS_EVENTOS['sala:crear'].safeParse([{ nombre: 'x'.repeat(17) }]).success).toBe(
      false,
    );
  });

  it('rechaza códigos con caracteres ambiguos o de otro largo', () => {
    for (const codigo of ['ABC0D', 'ABC1D', 'ABCOD', 'ABCID', 'ABCD', 'ABCDEF']) {
      const resultado = ESQUEMAS_EVENTOS['sala:unirse'].safeParse([{ codigo, nombre: 'Ana' }]);
      expect(resultado.success, codigo).toBe(false);
    }
  });

  it('acepta cualquier token no vacío de hasta 64 caracteres al reconectar', () => {
    const reconectar = ESQUEMAS_EVENTOS['sala:reconectar'];
    expect(reconectar.parse([{ codigo: 'abc23', token: 'x' }])).toEqual([
      { codigo: 'ABC23', token: 'x' },
    ]);
    expect(reconectar.safeParse([{ codigo: 'ABC23', token: 'x'.repeat(64) }]).success).toBe(true);
    expect(reconectar.safeParse([{ codigo: 'ABC23', token: '' }]).success).toBe(false);
    expect(reconectar.safeParse([{ codigo: 'ABC23', token: 'x'.repeat(65) }]).success).toBe(false);
    expect(reconectar.safeParse([{ codigo: 'ABC23' }]).success).toBe(false);
  });

  it('rechaza argumentos de más o de menos', () => {
    expect(ESQUEMAS_EVENTOS['sala:crear'].safeParse([]).success).toBe(false);
    expect(ESQUEMAS_EVENTOS['sala:crear'].safeParse([{ nombre: 'Ana' }, 1]).success).toBe(false);
    expect(ESQUEMAS_EVENTOS['sala:salir'].safeParse([]).success).toBe(true);
    expect(ESQUEMAS_EVENTOS['sala:salir'].safeParse([{}]).success).toBe(false);
  });

  it('recorta el mensaje de chat y rechaza uno vacío, de más de 200 caracteres o de varias líneas', () => {
    const chat = ESQUEMAS_EVENTOS['chat:enviar'];
    expect(chat.parse([{ texto: '  hola  ' }])).toEqual([{ texto: 'hola' }]);
    expect(chat.safeParse([{ texto: 'x'.repeat(200) }]).success).toBe(true);
    expect(chat.safeParse([{ texto: 'x'.repeat(201) }]).success).toBe(false);
    expect(chat.safeParse([{ texto: '   ' }]).success).toBe(false);
    expect(chat.safeParse([{ texto: 'a\nb' }]).success).toBe(false);
    expect(chat.safeParse([{ texto: 'a\tb' }]).success).toBe(false);
    expect(chat.parse([{ texto: '¡hola! 👍' }])).toEqual([{ texto: '¡hola! 👍' }]);
  });

  it('acepta solo tiempos de 15, 30 o 60 segundos y, sin indicarla, juega la ronda de 3 escalas', () => {
    const opciones = ESQUEMAS_EVENTOS['sala:opciones'];
    for (const segundosTurno of [15, 30, 60]) {
      expect(opciones.parse([{ segundosTurno }])).toEqual([{ segundosTurno, tresEscalas: true }]);
    }
    expect(opciones.parse([{ segundosTurno: 0, tresEscalas: false }])).toEqual([
      { segundosTurno: 0, tresEscalas: false },
    ]);
    for (const datos of [
      { segundosTurno: 45 },
      { segundosTurno: '30' },
      {},
      { segundosTurno: 0, tresEscalas: 'no' },
    ]) {
      expect(opciones.safeParse([datos]).success).toBe(false);
    }
  });

  it('expulsar pide un id no vacío y la revancha no lleva argumentos', () => {
    const expulsar = ESQUEMAS_EVENTOS['sala:expulsar'];
    expect(expulsar.safeParse([{ jugadorId: 'j2' }]).success).toBe(true);
    expect(expulsar.safeParse([{ jugadorId: '' }]).success).toBe(false);
    expect(expulsar.safeParse([{ jugadorId: 'x'.repeat(65) }]).success).toBe(false);
    expect(ESQUEMAS_EVENTOS['sala:revancha'].safeParse([]).success).toBe(true);
    expect(ESQUEMAS_EVENTOS['sala:revancha'].safeParse([{}]).success).toBe(false);
  });
});
