import { afterEach, describe, expect, it, vi } from 'vitest';
import { duracion } from './movimiento.js';

function preferir(reducir: boolean) {
  vi.stubGlobal('matchMedia', (consulta: string) => ({
    matches: reducir && consulta === '(prefers-reduced-motion: reduce)',
  }));
}

afterEach(() => vi.unstubAllGlobals());

describe('duracion', () => {
  it('con movimiento reducido las animaciones duran 0', () => {
    preferir(true);
    expect(duracion(250)).toBe(0);
  });

  it('sin esa preferencia conserva la duración', () => {
    preferir(false);
    expect(duracion(250)).toBe(250);
  });
});
