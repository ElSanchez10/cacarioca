import { describe, expect, it } from 'vitest';
import { JUGADORES_MAX, JUGADORES_MIN } from './index.js';

describe('límites de jugadores', () => {
  it('admite de 2 a 6 jugadores', () => {
    expect(JUGADORES_MIN).toBe(2);
    expect(JUGADORES_MAX).toBe(6);
  });
});
