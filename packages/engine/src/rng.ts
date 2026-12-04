import type { EstadoRng } from './tipos.js';

/** Deriva el estado inicial del generador a partir de una semilla de texto (hash cyrb128). */
export function crearRng(semilla: string): EstadoRng {
  let h1 = 1779033703;
  let h2 = 3144134277;
  let h3 = 1013904242;
  let h4 = 2773480762;
  for (let i = 0; i < semilla.length; i++) {
    const k = semilla.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4;
  h2 ^= h1;
  h3 ^= h1;
  h4 ^= h1;
  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}

/** Avanza el generador sfc32 y devuelve un valor en [0, 1) junto al nuevo estado. */
export function siguienteAleatorio(rng: EstadoRng): {
  readonly valor: number;
  readonly rng: EstadoRng;
} {
  const [a, b, c, d] = rng;
  const t = (((a + b) | 0) + d) | 0;
  const rotado = (c << 21) | (c >>> 11);
  return {
    valor: (t >>> 0) / 4294967296,
    rng: [(b ^ (b >>> 9)) >>> 0, (c + (c << 3)) >>> 0, (rotado + t) >>> 0, (d + 1) >>> 0],
  };
}

/** Fisher–Yates sobre una copia; no modifica la entrada. */
export function barajar<T>(
  elementos: readonly T[],
  rng: EstadoRng,
): { readonly elementos: T[]; readonly rng: EstadoRng } {
  const copia = [...elementos];
  let estadoRng = rng;
  for (let i = copia.length - 1; i > 0; i--) {
    const paso = siguienteAleatorio(estadoRng);
    estadoRng = paso.rng;
    const j = Math.floor(paso.valor * (i + 1));
    const actual = copia[i] as T;
    copia[i] = copia[j] as T;
    copia[j] = actual;
  }
  return { elementos: copia, rng: estadoRng };
}
