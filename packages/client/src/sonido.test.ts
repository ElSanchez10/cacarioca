import type { Evento } from '@cacarioca/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  crearReproductor,
  EstadoSonido,
  sonidoDeLote,
  type NombreSonido,
} from './sonido.svelte.js';
import { vistaDePrueba } from './vistaPrueba.js';

function crear(oculta = false) {
  const tocados: NombreSonido[] = [];
  const volumenes: number[] = [];
  const sonido = new EstadoSonido(
    (nombre, volumen) => {
      tocados.push(nombre);
      volumenes.push(volumen);
    },
    () => oculta,
  );
  return { sonido, tocados, volumenes };
}

const lote = (eventos: Evento[]) => ({ eventos, reparto: false });

const fin: Evento = {
  tipo: 'fin_ronda',
  resultado: { ronda: 1, ganadorId: 'j2', puntos: [] },
};

beforeEach(() => localStorage.clear());

afterEach(() => vi.unstubAllGlobals());

/** Contexto de audio que registra las frecuencias programadas. */
function contextoFalso(state: AudioContextState) {
  const frecuencias: number[] = [];
  const ganancias: number[] = [];
  const reanudar = vi.fn(() => Promise.resolve());
  const parametro = () => ({
    setValueAtTime(valor: number) {
      frecuencias.push(valor);
    },
    exponentialRampToValueAtTime() {},
  });
  vi.stubGlobal(
    'AudioContext',
    class {
      state = state;
      currentTime = 0;
      destination = {};
      resume = reanudar;
      createGain() {
        return {
          gain: {
            setValueAtTime(valor: number) {
              ganancias.push(valor);
            },
            exponentialRampToValueAtTime() {},
          },
          connect() {},
        };
      }
      createOscillator() {
        return { type: '', frequency: parametro(), connect() {}, start() {}, stop() {} };
      }
    },
  );
  return { frecuencias, ganancias, reanudar };
}

describe('sonidos de la partida', () => {
  it('en cada lote suena solo el efecto de mayor prioridad', () => {
    expect(sonidoDeLote([{ tipo: 'turno', jugadorId: 'j2' }, fin])).toBe('ganador');
    expect(sonidoDeLote([{ tipo: 'turno', jugadorId: 'j2' }])).toBeNull();
    expect(sonidoDeLote([{ tipo: 'robo_mazo', jugadorId: 'j2' }])).toBe('robar');
    expect(
      sonidoDeLote([
        { tipo: 'robo_mazo', jugadorId: 'j2' },
        {
          tipo: 'boto',
          jugadorId: 'j2',
          carta: { id: 'x', tipo: 'normal', palo: 'picas', numero: 3 },
        },
      ]),
    ).toBe('jugar');
  });

  it('suena al empezar un lote salvo con la pestaña oculta', () => {
    const visible = crear();
    visible.sonido.alEmpezar(lote([fin]));
    expect(visible.tocados).toEqual(['ganador']);

    const oculta = crear(true);
    oculta.sonido.alEmpezar(lote([fin]));
    expect(oculta.tocados).toEqual([]);
  });

  it('avisa una sola vez cuando pasa a ser el turno del jugador, también con la pestaña oculta', () => {
    const { sonido, tocados } = crear(true);
    const ajeno = vistaDePrueba({ turnoDe: 'j2' });
    const propio = vistaDePrueba({ turnoDe: 'j1' });

    sonido.alAplicar(ajeno, propio);
    sonido.alAplicar(propio, propio);
    sonido.alAplicar(propio, ajeno);

    expect(tocados).toEqual(['turno']);
  });

  it('toca un tic cuando el turno pasa a un rival, salvo con la pestaña oculta', () => {
    const { sonido, tocados } = crear();
    const propio = vistaDePrueba({ turnoDe: 'j1' });
    const beto = vistaDePrueba({ turnoDe: 'j2' });
    const caro = vistaDePrueba({ turnoDe: 'j3' });

    sonido.alAplicar(propio, beto);
    sonido.alAplicar(beto, beto);
    sonido.alAplicar(beto, caro);
    sonido.alAplicar(caro, propio);
    sonido.alAplicar(null, beto);
    sonido.alAplicar(beto, vistaDePrueba({ fase: { tipo: 'terminada', ganadorId: 'j2' } }));

    expect(tocados).toEqual(['turnoRival', 'turnoRival', 'turno', 'turnoRival']);

    const oculta = crear(true);
    oculta.sonido.alAplicar(propio, beto);
    expect(oculta.tocados).toEqual([]);
  });

  it('el tic de rival es un solo seno grave, Do4', () => {
    const { frecuencias } = contextoFalso('running');

    crearReproductor()('turnoRival');

    expect(frecuencias).toEqual([261.63]);
  });

  it('avisa el turno al recibir la primera vista si empieza el jugador', () => {
    const { sonido, tocados } = crear();

    sonido.alAplicar(null, vistaDePrueba());

    expect(tocados).toEqual(['turno']);
  });

  it('silenciado no suena nada y el silencio se recuerda', () => {
    const { sonido, tocados } = crear();

    sonido.alternar();
    sonido.alEmpezar(lote([fin]));
    sonido.alAplicar(vistaDePrueba({ turnoDe: 'j2' }), vistaDePrueba());

    expect(tocados).toEqual([]);
    expect(crear().sonido.silenciado).toBe(true);
  });

  it('el reproductor programa los dos senos de cada nota', () => {
    const { frecuencias } = contextoFalso('running');

    crearReproductor()('jugar');

    expect(frecuencias).toEqual([330, 495]);
  });

  it('el aviso de turno son dos senos, Do5 y Sol5, con una envolvente a la mitad del volumen', () => {
    const { frecuencias, ganancias } = contextoFalso('running');

    crearReproductor()('turno', 0.8);

    expect(frecuencias).toEqual([523.25, 783.99]);
    expect(ganancias).toHaveLength(1);
    expect(ganancias[0]).toBeCloseTo(0.4);
  });

  it('con volumen 0 no programa notas', () => {
    const { frecuencias } = contextoFalso('running');

    crearReproductor()('jugar', 0);

    expect(frecuencias).toEqual([]);
  });

  it('el volumen empieza en 0,7, se recuerda y al cambiarlo toca el aviso de turno', () => {
    const { sonido, tocados, volumenes } = crear();
    expect(sonido.volumen).toBe(0.7);

    sonido.cambiarVolumen(0.3);

    expect(tocados).toEqual(['turno']);
    expect(volumenes).toEqual([0.3]);
    expect(crear().sonido.volumen).toBe(0.3);
  });

  it('cambiar el volumen quita el silencio', () => {
    const { sonido } = crear();
    sonido.alternar();

    sonido.cambiarVolumen(0.5);

    expect(sonido.silenciado).toBe(false);
    expect(crear().sonido.silenciado).toBe(false);
  });

  it('los sonidos de la partida suenan con el volumen elegido', () => {
    const { sonido, volumenes } = crear();
    sonido.cambiarVolumen(0.4);

    sonido.alEmpezar(lote([fin]));

    expect(volumenes).toEqual([0.4, 0.4]);
  });

  it('con el audio suspendido pide reanudarlo y no programa notas atrasadas', () => {
    const { frecuencias, reanudar } = contextoFalso('suspended');

    crearReproductor()('turno');

    expect(reanudar).toHaveBeenCalled();
    expect(frecuencias).toEqual([]);
  });

  it('sin Web Audio no falla', () => {
    vi.stubGlobal('AudioContext', undefined);

    expect(() => crearReproductor()('ganador')).not.toThrow();
  });

  it('al reactivar el sonido toca una confirmación', () => {
    const { sonido, tocados } = crear();

    sonido.alternar();
    sonido.alternar();

    expect(sonido.silenciado).toBe(false);
    expect(tocados).toEqual(['jugar']);
    expect(crear().sonido.silenciado).toBe(false);
  });
});
