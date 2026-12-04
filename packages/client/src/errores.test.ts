import { describe, expect, it } from 'vitest';
import { textoDeError } from './errores.js';

describe('textoDeError', () => {
  it('traduce los códigos del servidor', () => {
    expect(textoDeError('SALA_LLENA')).toBe('La sala está llena');
    expect(textoDeError('NOMBRE_EN_USO')).toBe('Ya hay alguien con ese nombre en la sala');
  });

  it('traduce los códigos del motor y deja el genérico para los internos', () => {
    expect(textoDeError('PARTIDA_TERMINADA')).toBe('La partida ya terminó');
    expect(textoDeError('JUGADORES_INVALIDOS')).toBe('Algo salió mal. Intenta de nuevo');
  });

  it('usa el texto genérico para códigos desconocidos', () => {
    expect(textoDeError('OTRO')).toBe('Algo salió mal. Intenta de nuevo');
    expect(textoDeError('toString')).toBe('Algo salió mal. Intenta de nuevo');
  });

  it('traduce los códigos del chat, la expulsión y los permisos del anfitrión', () => {
    expect(textoDeError('CHAT_MUY_SEGUIDO')).toBe('Espera un momento antes de enviar otro mensaje');
    expect(textoDeError('JUGADOR_NO_ESTA')).toBe('Ese jugador ya no está en la sala');
    expect(textoDeError('NO_PUEDES_EXPULSARTE')).toBe('No puedes expulsarte a ti mismo');
    expect(textoDeError('SOLO_ANFITRION')).toBe('Solo el anfitrión puede hacer eso');
  });
});
