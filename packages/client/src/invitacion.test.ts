import { describe, expect, it } from 'vitest';
import {
  codigoCompleto,
  codigoDeInvitacion,
  enlaceInvitacion,
  normalizarCodigo,
} from './invitacion.js';

const ubicacion = (search: string) =>
  ({ origin: 'https://une.example', pathname: '/', search }) as Location;

describe('invitación', () => {
  it('normaliza minúsculas, espacios y enlaces completos', () => {
    expect(normalizarCodigo(' ab cde ')).toBe('ABCDE');
    expect(normalizarCodigo('https://une.example/?sala=abcde')).toBe('ABCDE');
    expect(normalizarCodigo('ABCDEFG')).toBe('ABCDE');
  });

  it('descarta caracteres fuera del alfabeto del código', () => {
    expect(normalizarCodigo('A0B1C')).toBe('ABC');
    expect(codigoCompleto('ABC')).toBe(false);
  });

  it('arma el enlace con el código en ?sala=', () => {
    expect(enlaceInvitacion('ABCDE', ubicacion(''))).toBe('https://une.example/?sala=ABCDE');
  });

  it('lee el código de la URL solo si está completo', () => {
    expect(codigoDeInvitacion(ubicacion('?sala=abcde'))).toBe('ABCDE');
    expect(codigoDeInvitacion(ubicacion('?sala=AB'))).toBe('');
    expect(codigoDeInvitacion(ubicacion(''))).toBe('');
  });
});
