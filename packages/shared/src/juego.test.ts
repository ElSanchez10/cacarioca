import { describe, expect, it } from 'vitest';
import { NOMBRE_JUEGO } from './juego.js';

describe('juego', () => {
  it('expone el nombre del juego', () => {
    expect(NOMBRE_JUEGO).toBe('Cacarioca');
  });
});
