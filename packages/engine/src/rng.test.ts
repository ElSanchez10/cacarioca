import { describe, expect, it } from 'vitest';
import { barajar, crearRng, siguienteAleatorio } from './rng.js';
import type { EstadoRng } from './tipos.js';

function secuencia(rng: EstadoRng, cantidad: number): number[] {
  const valores: number[] = [];
  let actual = rng;
  for (let i = 0; i < cantidad; i++) {
    const paso = siguienteAleatorio(actual);
    valores.push(paso.valor);
    actual = paso.rng;
  }
  return valores;
}

describe('crearRng', () => {
  it('deriva siempre el mismo estado de la misma semilla', () => {
    expect(crearRng('partida-1')).toEqual(crearRng('partida-1'));
  });

  it('deriva estados distintos de semillas distintas', () => {
    expect(crearRng('partida-1')).not.toEqual(crearRng('partida-2'));
  });

  it('coincide con los valores de referencia', () => {
    expect(crearRng('referencia')).toEqual([2673844669, 1740509022, 2625962485, 4290429300]);
  });
});

describe('siguienteAleatorio', () => {
  it('coincide con los valores de referencia', () => {
    expect(siguienteAleatorio(crearRng('referencia'))).toEqual({
      valor: 0.026740226661786437,
      rng: [1737347161, 2158825885, 1166803759, 4290429301],
    });
  });

  it('produce la misma secuencia con la misma semilla', () => {
    expect(secuencia(crearRng('42'), 20)).toEqual(secuencia(crearRng('42'), 20));
  });

  it('produce secuencias distintas con semillas distintas', () => {
    expect(secuencia(crearRng('42'), 20)).not.toEqual(secuencia(crearRng('43'), 20));
  });

  it('devuelve valores en el intervalo [0, 1)', () => {
    for (const valor of secuencia(crearRng('7'), 1000)) {
      expect(valor).toBeGreaterThanOrEqual(0);
      expect(valor).toBeLessThan(1);
    }
  });
});

describe('barajar', () => {
  const base = Array.from({ length: 30 }, (_, i) => i);

  it('no modifica el arreglo de entrada', () => {
    const entrada = [...base];
    barajar(entrada, crearRng('1'));
    expect(entrada).toEqual(base);
  });

  it('devuelve una permutación de los mismos elementos', () => {
    const { elementos } = barajar(base, crearRng('1'));
    expect([...elementos].sort((x, y) => x - y)).toEqual(base);
    expect(elementos).not.toEqual(base);
  });

  it('coincide con el orden de referencia', () => {
    expect(barajar([0, 1, 2, 3, 4, 5, 6, 7, 8, 9], crearRng('referencia')).elementos).toEqual([
      6, 2, 3, 9, 5, 4, 1, 7, 8, 0,
    ]);
  });

  it('es reproducible con la misma semilla y distinto con otra', () => {
    expect(barajar(base, crearRng('99'))).toEqual(barajar(base, crearRng('99')));
    expect(barajar(base, crearRng('99')).elementos).not.toEqual(
      barajar(base, crearRng('100')).elementos,
    );
  });

  it('avanza el estado del generador', () => {
    const inicial = crearRng('5');
    expect(barajar(base, inicial).rng).not.toEqual(inicial);
  });
});
