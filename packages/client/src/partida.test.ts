import { describe, expect, it, vi } from 'vitest';
import type { Evento } from '@cacarioca/shared';
import { EstadoPartida, type Animador, type Lote } from './partida.svelte.js';
import { crearSocketFalso } from './socketFalso.js';
import { vistaDePrueba } from './vistaPrueba.js';

/** El motor todavía no tiene acciones; el envío se prueba con una cualquiera. */
const accion = { tipo: 'robar' } as never;
const otra = { tipo: 'pasar' } as never;

function crear(ahora?: () => number) {
  const falso = crearSocketFalso();
  const partida = new EstadoPartida(falso.socket, 5_000, ahora);
  falso.recibir('partida:vista', vistaDePrueba());
  return { falso, partida };
}

describe('EstadoPartida', () => {
  it('envía cada acción con la versión de la vista actual', async () => {
    const { falso, partida } = crear();

    await partida.actuar(accion);

    expect(falso.emisiones).toEqual([
      { evento: 'partida:accion', datos: { version: 4, accion: { tipo: 'robar' } } },
    ]);
  });

  it('ante una versión desactualizada no muestra error', async () => {
    const { falso, partida } = crear();
    falso.responderCon(() => ({ ok: false, error: 'VERSION_DESACTUALIZADA' }));

    await partida.actuar(accion);

    expect(partida.error).toBe('');
  });

  it('una vista recibida tras reconectar borra el error de una acción previa', async () => {
    const { falso, partida } = crear();
    falso.responderCon(() => ({ ok: false, error: 'NO_ESTAS_EN_SALA' }));

    await partida.actuar(accion);
    expect(partida.error).toBe('Ya no estás en esa sala');
    falso.recibir('partida:vista', vistaDePrueba());

    expect(partida.error).toBe('');
  });

  it('muestra el error del motor hasta que llega una vista nueva', async () => {
    const { falso, partida } = crear();
    falso.responderCon(() => ({ ok: false, error: 'PARTIDA_TERMINADA' }));

    await partida.actuar(accion);
    expect(partida.error).toBe('La partida ya terminó');
    falso.recibir('partida:vista', vistaDePrueba({ version: 5 }));

    expect(partida.error).toBe('');
  });

  it('sin respuesta del servidor muestra el texto genérico y deja de esperar', async () => {
    const { falso, partida } = crear();
    falso.responderCon(() => new Error('timeout'));

    await partida.actuar(otra);

    expect(partida.error).toBe('Algo salió mal. Intenta de nuevo');
    expect(partida.enviando).toBe(false);
  });

  it('no envía una segunda acción mientras espera la respuesta de la primera', async () => {
    const { falso, partida } = crear();

    const primera = partida.actuar(accion);
    await partida.actuar(otra);
    await primera;

    expect(falso.emisiones.map((e) => e.datos)).toEqual([
      { version: 4, accion: { tipo: 'robar' } },
    ]);
  });

  it('cuenta los segundos que quedan del temporizador recibido', () => {
    let ahora = 1_000;
    const { falso, partida } = crear(() => ahora);

    expect(partida.segundosRestantes()).toBeNull();
    falso.recibir('partida:temporizador', { jugadorId: 'j1', version: 4, restanteMs: 30_000 });
    expect(partida.segundosRestantes()).toBe(30);
    ahora += 12_400;
    expect(partida.segundosRestantes()).toBe(18);
    ahora += 60_000;
    expect(partida.segundosRestantes()).toBe(0);
  });

  it('un turno sin límite borra el temporizador anterior', () => {
    const { falso, partida } = crear();

    falso.recibir('partida:temporizador', { jugadorId: 'j1', version: 4, restanteMs: 10_000 });
    falso.recibir('partida:temporizador', { jugadorId: 'j2', version: 5, restanteMs: null });

    expect(partida.segundosRestantes()).toBeNull();
  });

  it('los eventos que no se anuncian no cambian la última jugada', () => {
    const { falso, partida } = crear();

    falso.recibir('partida:eventos', {
      version: 5,
      automatica: true,
      eventos: [{ tipo: 'turno', jugadorId: 'j2' }],
    });
    falso.recibir('partida:vista', vistaDePrueba({ version: 5, turnoDe: 'j2' }));

    expect(partida.ultimaJugada).toBe('');
  });

  it('avisa cuando un rival se desconecta y cuando vuelve', () => {
    const { falso, partida } = crear();

    falso.recibir('jugador:desconectado', { jugadorId: 'j2' });
    expect(partida.ultimaJugada).toBe('Beto se desconectó');
    falso.recibir('jugador:reconectado', { jugadorId: 'j2' });
    expect(partida.ultimaJugada).toBe('Beto volvió');
  });

  it('si alguien sale, descarta la partida y avisa quién la canceló', () => {
    const { falso, partida } = crear();

    falso.recibir('partida:cancelada', { jugadorId: 'j2' });

    expect(partida.vista).toBeNull();
    expect(partida.cancelacion).toBe('Beto salió y la partida se canceló');
    falso.recibir('partida:vista', vistaDePrueba());
    expect(partida.cancelacion).toBe('');
  });

  it('al volver a la sala descarta la partida terminada', () => {
    const { falso, partida } = crear();
    falso.recibir('partida:vista', vistaDePrueba({ fase: { tipo: 'terminada', ganadorId: 'j2' } }));

    partida.volverASala();

    expect(partida.vista).toBeNull();
    expect(partida.ultimaJugada).toBe('');
  });
});

/** Animador que termina cada lote solo cuando la prueba lo indica. */
function animadorManual() {
  const lotes: Lote[] = [];
  const terminar: (() => void)[] = [];
  const animador: Animador = (lote) =>
    new Promise<void>((resolve) => {
      lotes.push(lote);
      terminar.push(resolve);
    });
  return {
    animador,
    lotes,
    /** Termina la animación en curso y deja correr lo que sigue. */
    async terminar() {
      terminar.shift()?.();
      await new Promise((resolve) => setTimeout(resolve, 0));
    },
  };
}

const jugoBeto: Evento[] = [{ tipo: 'turno', jugadorId: 'j1' }];

function recibirAccion(falso: ReturnType<typeof crearSocketFalso>, version: number) {
  falso.recibir('partida:eventos', { version, automatica: false, eventos: jugoBeto });
  falso.recibir('partida:vista', vistaDePrueba({ version }));
}

describe('EstadoPartida con animaciones', () => {
  it('muestra la vista nueva recién cuando termina la animación de sus eventos', async () => {
    const { falso, partida } = crear();
    const manual = animadorManual();
    partida.animador = manual.animador;

    recibirAccion(falso, 5);

    expect(manual.lotes).toEqual([{ eventos: jugoBeto, reparto: false }]);
    expect(partida.animando).toBe(true);
    expect(partida.vista?.version).toBe(4);
    await manual.terminar();
    expect(partida.vista?.version).toBe(5);
    expect(partida.animando).toBe(false);
  });

  it('anima los lotes de a uno y en el orden en que llegaron', async () => {
    const { falso, partida } = crear();
    const manual = animadorManual();
    partida.animador = manual.animador;

    recibirAccion(falso, 5);
    recibirAccion(falso, 6);

    expect(manual.lotes).toHaveLength(1);
    await manual.terminar();
    expect(partida.vista?.version).toBe(5);
    expect(manual.lotes).toHaveLength(2);
    await manual.terminar();
    expect(partida.vista?.version).toBe(6);
  });

  it('con lotes atrasados los aplica sin animar hasta alcanzar al último', async () => {
    const { falso, partida } = crear();
    const manual = animadorManual();
    partida.animador = manual.animador;

    recibirAccion(falso, 5);
    recibirAccion(falso, 6);
    recibirAccion(falso, 7);
    recibirAccion(falso, 8);
    await manual.terminar();

    expect(manual.lotes).toHaveLength(1);
    expect(partida.vista?.version).toBe(8);
    expect(partida.animando).toBe(false);
  });

  it('sin mesa que anime aplica cada vista al llegar', () => {
    const { falso, partida } = crear();

    recibirAccion(falso, 5);

    expect(partida.vista?.version).toBe(5);
    expect(partida.animando).toBe(false);
  });

  it('no envía acciones mientras anima', async () => {
    const { falso, partida } = crear();
    partida.animador = animadorManual().animador;
    recibirAccion(falso, 5);

    await partida.actuar(accion);

    expect(falso.emisiones).toEqual([]);
  });

  it('si la partida se cancela durante una animación, no aplica la vista animada', async () => {
    const { falso, partida } = crear();
    const manual = animadorManual();
    partida.animador = manual.animador;
    recibirAccion(falso, 5);

    falso.recibir('partida:cancelada', { jugadorId: 'j2' });
    await manual.terminar();

    expect(partida.vista).toBeNull();
    expect(partida.animando).toBe(false);
  });

  it('una vista sin eventos espera a que termine la animación en curso', async () => {
    const { falso, partida } = crear();
    const manual = animadorManual();
    partida.animador = manual.animador;
    recibirAccion(falso, 5);

    falso.recibir('partida:vista', vistaDePrueba({ version: 6 }));
    expect(partida.vista?.version).toBe(4);
    await manual.terminar();

    expect(partida.vista?.version).toBe(6);
    expect(manual.lotes).toHaveLength(1);
  });

  it('una partida nueva que llega durante la animación de la anterior se muestra al terminar', async () => {
    const { falso, partida } = crear();
    const manual = animadorManual();
    partida.animador = manual.animador;
    recibirAccion(falso, 5);

    partida.volverASala();
    falso.recibir('partida:vista', vistaDePrueba({ version: 0 }));
    await manual.terminar();

    expect(partida.vista?.version).toBe(0);
    expect(partida.animando).toBe(false);
  });

  it('si la animación no termina, aplica la vista al vencer el plazo', async () => {
    vi.useFakeTimers();
    try {
      const { falso, partida } = crear();
      partida.animador = () => new Promise<void>(() => {});
      recibirAccion(falso, 5);

      await vi.advanceTimersByTimeAsync(3_000);

      expect(partida.vista?.version).toBe(5);
      expect(partida.animando).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('el reparto se anima sobre la vista actual sin reemplazarla', async () => {
    const { partida } = crear();
    const manual = animadorManual();
    partida.animador = manual.animador;

    partida.repartir();

    expect(manual.lotes).toEqual([{ eventos: [], reparto: true }]);
    await manual.terminar();
    expect(partida.vista?.version).toBe(4);
  });

  it('avisa al oyente al empezar cada lote y al aplicar cada vista', () => {
    const { falso, partida } = crear();
    const registro: string[] = [];
    partida.oyente = {
      alEmpezar: (lote) => registro.push(`empieza ${lote.eventos.length}`),
      alAplicar: (anterior, vista) => registro.push(`aplica ${anterior?.version}→${vista.version}`),
    };

    recibirAccion(falso, 5);

    expect(registro).toEqual(['empieza 1', 'aplica 4→5']);
  });
});
