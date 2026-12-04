import type { Carta, Juego, VistaPublica, VistaSala } from '@cacarioca/shared';
import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { flushSync } from 'svelte';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import Mesa from './Mesa.svelte';
import { EstadoSala } from './sala.svelte.js';
import { crearSocketFalso } from './socketFalso.js';
import { vistaDePrueba } from './vistaPrueba.js';

function normal(palo: 'picas' | 'corazones' | 'diamantes' | 'treboles', numero: number): Carta {
  return { id: `${palo}-${numero}-1`, tipo: 'normal', palo, numero } as Carta;
}

const sietes = [normal('picas', 7), normal('corazones', 7), normal('diamantes', 7)];
const reyes = [normal('picas', 13), normal('corazones', 13), normal('treboles', 13)];
const nueve = normal('picas', 9);
const sieteTreboles = normal('treboles', 7);

function montar(vista: VistaPublica, sala?: VistaSala) {
  const falso = crearSocketFalso();
  const estado = new EstadoSala(falso.socket);
  if (sala) falso.recibir('sala:estado', sala);
  falso.recibir('partida:vista', vista);
  flushSync();
  render(Mesa, { estado, vista });
  const acciones = () =>
    falso.emisiones
      .filter((e) => e.evento === 'partida:accion')
      .map((e) => (e.datos as { accion: unknown }).accion);
  return { falso, estado, acciones };
}

const carta = (nombre: string) => screen.getByRole('button', { name: nombre });

beforeEach(() => {
  // jsdom no implementa la Web Animations API que usan las transiciones.
  Element.prototype.getAnimations = () => [];
  Element.prototype.animate = (() => {
    const animacion = { cancel() {}, finished: Promise.resolve(), onfinish: null as unknown };
    queueMicrotask(() => (animacion.onfinish as (() => void) | null)?.());
    return animacion;
  }) as unknown as Element['animate'];
});

afterEach(() => {
  Reflect.deleteProperty(Element.prototype, 'getAnimations');
  Reflect.deleteProperty(Element.prototype, 'animate');
});

describe('Mesa', () => {
  it('muestra la ronda, el contrato, el turno y la pista', () => {
    montar(vistaDePrueba());

    expect(screen.getByText('Ronda 1 de 7')).toBeTruthy();
    expect(document.querySelector('.contrato')?.textContent).toBe('Contrato: 2 tríos');
    expect(screen.getByText('¡Tu turno!')).toBeTruthy();
    expect(screen.getByText('Roba del mazo o del pozo')).toBeTruthy();
  });

  it('roba del mazo o del pozo solo cuando corresponde', async () => {
    const { acciones } = montar(vistaDePrueba({ puedeRobarPozo: false }));

    const pozo = screen.getByRole('button', { name: /^Pozo: K de picas/ }) as HTMLButtonElement;
    expect(pozo.disabled).toBe(true);
    await fireEvent.click(screen.getByRole('button', { name: 'Robar del mazo, 59 cartas' }));

    expect(acciones()).toEqual([{ tipo: 'robar_mazo' }]);
  });

  it('«Bajarme» se habilita solo con grupos que cumplen el contrato y explica por qué', async () => {
    const { acciones } = montar(
      vistaDePrueba({
        paso: 'jugar',
        puedeBajarse: true,
        puedeBotar: true,
        mano: [...sietes, ...reyes, nueve],
      }),
    );
    const bajarme = () => screen.getByRole('button', { name: 'Bajarme' }) as HTMLButtonElement;

    expect(bajarme().disabled).toBe(true);
    expect(screen.getByText('Arma los grupos del contrato: 2 tríos')).toBeTruthy();
    for (const nombre of ['7 de picas', '7 de corazones', '7 de diamantes']) {
      await fireEvent.click(carta(nombre));
    }
    await fireEvent.click(screen.getByRole('button', { name: 'Formar grupo' }));
    expect(bajarme().disabled).toBe(true);
    expect(screen.getByText('Tus grupos forman 1 trío; la ronda pide 2 tríos')).toBeTruthy();

    for (const nombre of ['K de picas', 'K de corazones', 'K de tréboles']) {
      await fireEvent.click(carta(nombre));
    }
    await fireEvent.click(screen.getByRole('button', { name: 'Formar grupo' }));
    expect(bajarme().disabled).toBe(false);
    await fireEvent.click(bajarme());

    expect(acciones()).toEqual([
      {
        tipo: 'bajarse',
        grupos: [{ cartaIds: sietes.map((c) => c.id) }, { cartaIds: reyes.map((c) => c.id) }],
      },
    ]);
  });

  it('un grupo que no es trío ni escala se señala y se puede deshacer', async () => {
    montar(vistaDePrueba({ paso: 'jugar', puedeBajarse: true, mano: [...sietes, nueve] }));
    for (const nombre of ['7 de picas', '7 de corazones', '9 de picas']) {
      await fireEvent.click(carta(nombre));
    }
    await fireEvent.click(screen.getByRole('button', { name: 'Formar grupo' }));

    expect(screen.getByText('El grupo 1 no es un trío ni una escala')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '9 de picas' })).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: 'Deshacer el grupo 1' }));
    expect(carta('9 de picas')).toBeTruthy();
  });

  it('«Armar mi contrato» usa la bajada que ofrece el motor', async () => {
    montar(
      vistaDePrueba({
        paso: 'jugar',
        puedeBajarse: true,
        mano: [...sietes, ...reyes, nueve],
        bajada: [{ cartaIds: sietes.map((c) => c.id) }, { cartaIds: reyes.map((c) => c.id) }],
      }),
    );

    await fireEvent.click(screen.getByRole('button', { name: 'Armar mi contrato' }));

    expect(screen.getByRole('group', { name: 'Grupos para bajarte' })).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Bajarme' }) as HTMLButtonElement).disabled).toBe(
      false,
    );
  });

  it('con el comodín en una punta se elige si va al inicio o al final', async () => {
    const escala = [
      { id: 'comodin-1', tipo: 'comodin' } as Carta,
      normal('picas', 3),
      normal('picas', 4),
      normal('picas', 5),
    ];
    const { acciones } = montar(
      vistaDePrueba({
        paso: 'jugar',
        puedeBajarse: true,
        contrato: { trios: 1, escalas: 1 },
        mano: [...escala, ...sietes.slice(0, 2), sieteTreboles, nueve],
      }),
    );
    for (const nombre of ['Comodín', '3 de picas', '4 de picas', '5 de picas']) {
      await fireEvent.click(carta(nombre));
    }
    await fireEvent.click(screen.getByRole('button', { name: 'Formar grupo' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Comodín al inicio' }));
    for (const nombre of ['7 de picas', '7 de corazones', '7 de tréboles']) {
      await fireEvent.click(carta(nombre));
    }
    await fireEvent.click(screen.getByRole('button', { name: 'Formar grupo' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Bajarme' }));

    expect(acciones()).toEqual([
      {
        tipo: 'bajarse',
        grupos: [
          { cartaIds: escala.map((c) => c.id), punta: 'abajo' },
          { cartaIds: [sietes[0]!.id, sietes[1]!.id, sieteTreboles.id] },
        ],
      },
    ]);
  });

  it('bota la carta elegida con el botón o tocando el pozo', async () => {
    const { acciones } = montar(
      vistaDePrueba({ paso: 'jugar', puedeBotar: true, puedeRobarPozo: false, mano: [nueve] }),
    );

    await fireEvent.click(carta('9 de picas'));
    await fireEvent.click(screen.getByRole('button', { name: 'Botar 9 de picas' }));
    await fireEvent.click(carta('9 de picas'));
    await fireEvent.click(screen.getByRole('button', { name: 'Botar 9 de picas al pozo' }));

    expect(acciones()).toEqual([
      { tipo: 'botar', cartaId: nueve.id },
      { tipo: 'botar', cartaId: nueve.id },
    ]);
  });

  describe('acomodar', () => {
    const trioDeBeto: Juego = {
      id: '1-1',
      jugadorId: 'j2',
      tipo: 'trio',
      numero: 7,
      cartas: sietes,
    };
    const bajada = () =>
      vistaDePrueba({
        paso: 'jugar',
        puedeAcomodar: true,
        puedeBotar: true,
        puedeRobarPozo: false,
        mano: [sieteTreboles, nueve],
        juegos: [trioDeBeto],
        acomodos: [{ cartaId: sieteTreboles.id, juegoId: '1-1', punta: null }],
        jugadores: [
          { id: 'j1', nombre: 'Ana', cartas: 2, bajado: true, puntos: 0, rondasGanadas: 0 },
          { id: 'j2', nombre: 'Beto', cartas: 8, bajado: true, puntos: 0, rondasGanadas: 0 },
        ],
      });

    it('al tocar una carta que cabe se ilumina el juego y al tocarlo la carta queda puesta', async () => {
      const { acciones } = montar(bajada());

      expect(screen.getByRole('img', { name: 'Trío de 7 de Beto' })).toBeTruthy();
      await fireEvent.click(carta('7 de tréboles'));
      await fireEvent.click(screen.getByRole('button', { name: 'Acomodar en Trío de 7 de Beto' }));

      expect(acciones()).toEqual([{ tipo: 'acomodar', cartaId: sieteTreboles.id, juegoId: '1-1' }]);
    });

    it('una carta que no cabe no ilumina ningún juego', async () => {
      montar(bajada());

      await fireEvent.click(carta('9 de picas'));

      expect(screen.queryByRole('button', { name: /^Acomodar/ })).toBeNull();
      expect(screen.getByText('9 de picas no cabe en ningún juego')).toBeTruthy();
    });

    it('en una escala que acepta la carta por las dos puntas se elige la punta', async () => {
      const escala: Juego = {
        id: '1-2',
        jugadorId: 'j2',
        tipo: 'escala',
        palo: 'picas',
        inicio: 1,
        cartas: Array.from({ length: 12 }, (_, i) => normal('picas', i + 1)),
      };
      const comodin: Carta = { id: 'comodin-2', tipo: 'comodin' };
      const { acciones } = montar(
        vistaDePrueba({
          ...bajada(),
          mano: [comodin],
          juegos: [escala],
          acomodos: [
            { cartaId: comodin.id, juegoId: '1-2', punta: 'abajo' },
            { cartaId: comodin.id, juegoId: '1-2', punta: 'arriba' },
          ],
        }),
      );

      await fireEvent.click(carta('Comodín'));
      await fireEvent.click(
        screen.getByRole('button', {
          name: 'Acomodar al final de Escala de picas del A al Q de Beto',
        }),
      );

      expect(acciones()).toEqual([
        { tipo: 'acomodar', cartaId: comodin.id, juegoId: '1-2', punta: 'arriba' },
      ]);
    });
  });

  it('al cerrar la ronda muestra quién salió y los puntos sobre la mesa', async () => {
    const { acciones } = montar(
      vistaDePrueba({
        fase: { tipo: 'ronda_terminada', ganadorId: 'j2' },
        resultados: [
          {
            ronda: 1,
            ganadorId: 'j2',
            puntos: [
              { jugadorId: 'j1', puntos: 37 },
              { jugadorId: 'j2', puntos: 0 },
            ],
          },
        ],
        jugadores: [
          { id: 'j1', nombre: 'Ana', cartas: 2, bajado: true, puntos: 37, rondasGanadas: 0 },
          { id: 'j2', nombre: 'Beto', cartas: 0, bajado: true, puntos: 0, rondasGanadas: 1 },
        ],
      }),
    );

    const fin = screen.getByRole('region', { name: 'Beto salió y ganó la ronda 1' });
    expect(within(fin).getByRole('row', { name: 'Ana +37 37' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Juegos en la mesa' })).toBeTruthy();
    await fireEvent.click(within(fin).getByRole('button', { name: 'Siguiente ronda' }));

    expect(acciones()).toEqual([{ tipo: 'siguiente_ronda' }]);
  });

  it('al terminar la partida muestra al ganador, el marcador y la revancha', async () => {
    const sala: VistaSala = {
      codigo: 'ABCDE',
      anfitrionId: 'j1',
      enPartida: false,
      opciones: { segundosTurno: 30 },
      revancha: ['j2'],
      jugadores: [
        { id: 'j1', nombre: 'Ana', conectado: true },
        { id: 'j2', nombre: 'Beto', conectado: true },
      ],
    };
    const { falso } = montar(
      vistaDePrueba({
        ronda: 7,
        fase: { tipo: 'terminada', ganadorId: 'j1' },
        jugadores: [
          { id: 'j1', nombre: 'Ana', cartas: 0, bajado: true, puntos: 40, rondasGanadas: 4 },
          { id: 'j2', nombre: 'Beto', cartas: 5, bajado: true, puntos: 95, rondasGanadas: 3 },
        ],
      }),
      sala,
    );

    const fin = screen.getByRole('region', { name: '¡Ganaste la partida!' });
    expect(within(fin).getByRole('table')).toBeTruthy();
    expect(within(fin).getByText('Listos: 1 de 2')).toBeTruthy();
    await fireEvent.click(within(fin).getByRole('button', { name: 'Jugar otra vez' }));

    expect(falso.emisiones.at(-1)?.evento).toBe('sala:revancha');
  });
});
