import { describe, expect, it } from 'vitest';
import { sinRepeticion } from './teclado.js';

const tecla = (key: string, repeat: boolean) =>
  new KeyboardEvent('keydown', { key, repeat, cancelable: true });

describe('sinRepeticion', () => {
  it('anula Enter y Espacio mantenidos', () => {
    const enter = tecla('Enter', true);
    const espacio = tecla(' ', true);

    sinRepeticion(enter);
    sinRepeticion(espacio);

    expect(enter.defaultPrevented).toBe(true);
    expect(espacio.defaultPrevented).toBe(true);
  });

  it('deja pasar la primera pulsación y otras teclas', () => {
    const enter = tecla('Enter', false);
    const escape = tecla('Escape', true);

    sinRepeticion(enter);
    sinRepeticion(escape);

    expect(enter.defaultPrevented).toBe(false);
    expect(escape.defaultPrevented).toBe(false);
  });
});
