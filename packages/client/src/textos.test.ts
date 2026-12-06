import { OPCIONES_SALA_POR_DEFECTO, type Carta, type Evento } from '@cacarioca/shared';
import { describe, expect, it } from 'vitest';
import {
  cantidadCartas,
  motivoBajada,
  nombreCarta,
  nombreJuego,
  nombreJugador,
  pistaDeAccion,
  rangoDe,
  reglasDeSala,
  textoContrato,
  textoEventos,
} from './textos.js';
import { vistaDePrueba } from './vistaPrueba.js';

const vista = vistaDePrueba();
const sieteCorazones: Carta = { id: 'c7', tipo: 'normal', palo: 'corazones', numero: 7 };

describe('textos', () => {
  it('nombra al jugador de la vista y deja vacío si no está', () => {
    expect(nombreJugador(vista, 'j2')).toBe('Beto');
    expect(nombreJugador(vista, 'x')).toBe('');
  });

  it('nombra las cartas y sus rangos', () => {
    expect(nombreCarta(sieteCorazones)).toBe('7 de corazones');
    expect(nombreCarta({ id: 'a', tipo: 'normal', palo: 'picas', numero: 1 })).toBe('As de picas');
    expect(nombreCarta({ id: 'q', tipo: 'normal', palo: 'treboles', numero: 12 })).toBe(
      'Q de tréboles',
    );
    expect(nombreCarta({ id: 'j', tipo: 'comodin' })).toBe('Comodín');
    expect([1, 10, 11, 13].map((n) => rangoDe(n as 1 | 10 | 11 | 13))).toEqual([
      'A',
      '10',
      'J',
      'K',
    ]);
  });

  it('habla en segunda persona de las acciones propias y nombra a los demás', () => {
    expect(
      textoEventos(
        [
          { tipo: 'robo_pozo', jugadorId: 'j1', carta: sieteCorazones },
          { tipo: 'bajo', jugadorId: 'j1', juegos: [] },
        ],
        false,
        vista,
      ),
    ).toBe('Robaste el 7 de corazones del pozo. Te bajaste');
    expect(
      textoEventos(
        [
          { tipo: 'robo_mazo', jugadorId: 'j2' },
          { tipo: 'acomodo', jugadorId: 'j2', carta: { id: 'k', tipo: 'comodin' }, juegoId: '1-1' },
          { tipo: 'boto', jugadorId: 'j2', carta: sieteCorazones },
        ],
        false,
        vista,
      ),
    ).toBe('Beto robó del mazo. Beto acomodó un comodín. Beto botó el 7 de corazones');
  });

  it('marca la primera frase de una jugada automática y no anuncia el turno', () => {
    expect(
      textoEventos(
        [
          { tipo: 'rebarajado', cartas: 30 },
          { tipo: 'robo_mazo', jugadorId: 'j2' },
          { tipo: 'turno', jugadorId: 'j1' },
        ],
        true,
        vista,
      ),
    ).toBe('Se acabó el mazo: se rebarajó el pozo (automática). Beto robó del mazo');
  });

  it('anuncia el fin de ronda, la ronda nueva y el ganador de la partida', () => {
    const eventos: Evento[] = [
      { tipo: 'fin_ronda', resultado: { ronda: 3, ganadorId: 'j2', puntos: [] } },
      { tipo: 'nueva_ronda', ronda: 4 },
    ];
    expect(textoEventos(eventos, false, vista)).toBe('Beto ganó la ronda 3. Empieza la ronda 4');
    expect(
      textoEventos(
        [{ tipo: 'fin_ronda', resultado: { ronda: 2, ganadorId: null, puntos: [] } }],
        false,
        vista,
      ),
    ).toBe('Se acabó el mazo: la ronda 2 terminó sin ganador');
    expect(textoEventos([{ tipo: 'fin_partida', ganadorId: 'j1' }], false, vista)).toBe(
      '¡Ganaste la partida!',
    );
  });
});

describe('reglasDeSala', () => {
  it('por defecto el turno no tiene límite de tiempo', () => {
    expect(reglasDeSala(OPCIONES_SALA_POR_DEFECTO)[0]).toEqual({
      nombre: 'Tiempo de turno',
      valor: 'Sin límite',
      detalle:
        'Cada uno se toma el tiempo que quiera; si alguien se desconecta, el servidor juega por él',
    });
  });

  it('con tiempo de turno, avisa que el servidor juega si no se juega a tiempo', () => {
    expect(reglasDeSala({ segundosTurno: 30, tresEscalas: true })[0]).toEqual({
      nombre: 'Tiempo de turno',
      valor: '30 s',
      detalle: 'Si no juegas a tiempo, el servidor juega por ti',
    });
  });

  it('dice si se juega la ronda de 3 escalas', () => {
    expect(reglasDeSala(OPCIONES_SALA_POR_DEFECTO)[1]).toEqual({
      nombre: 'Ronda de 3 escalas',
      valor: 'Sí',
      detalle: 'Se juegan las 9 rondas',
    });
    expect(reglasDeSala({ segundosTurno: 0, tresEscalas: false })[1]).toEqual({
      nombre: 'Ronda de 3 escalas',
      valor: 'No',
      detalle: 'Se salta la ronda de 3 escalas: la partida tiene 8 rondas',
    });
  });
});

describe('textos de la mesa', () => {
  it('describe el contrato de cada ronda', () => {
    expect(textoContrato({ trios: 2, escalas: 0 })).toBe('2 tríos');
    expect(textoContrato({ trios: 1, escalas: 1 })).toBe('1 trío y 1 escala');
    expect(textoContrato({ trios: 0, escalas: 3 })).toBe('3 escalas');
    expect(textoContrato({ trios: 0, escalas: 0, larga: 'sucia' })).toBe('escala sucia');
    expect(textoContrato({ trios: 0, escalas: 0, larga: 'real' })).toBe('escala real');
    expect(cantidadCartas(1)).toBe('1 carta');
    expect(cantidadCartas(12)).toBe('12 cartas');
  });

  it('nombra los juegos de la mesa con su dueño', () => {
    const siete = { id: 'c', tipo: 'normal', palo: 'picas', numero: 7 } as const;
    expect(
      nombreJuego(
        { id: '1-1', jugadorId: 'j2', tipo: 'trio', numero: 7, cartas: [siete, siete, siete] },
        vista,
      ),
    ).toBe('Trío de 7 de Beto');
    expect(
      nombreJuego(
        {
          id: '1-2',
          jugadorId: 'j1',
          tipo: 'escala',
          palo: 'corazones',
          inicio: 12,
          cartas: [siete, siete, siete, siete],
        },
        vista,
      ),
    ).toBe('Escala de corazones del Q al 2 tuyo');
  });

  it.each([
    ['fuera de turno', vistaDePrueba({ turnoDe: 'j2' }), 'Espera tu turno…'],
    ['al empezar el turno', vistaDePrueba(), 'Roba del mazo o del pozo'],
    [
      'tras robar, pudiendo bajarse',
      vistaDePrueba({ paso: 'jugar', puedeBajarse: true }),
      'Arma tu contrato y bájate, o bota una carta',
    ],
    [
      'tras robar, ya bajado',
      vistaDePrueba({ paso: 'jugar', puedeAcomodar: true }),
      'Acomoda cartas en los juegos de la mesa o bota una carta',
    ],
    [
      'en el primer turno',
      vistaDePrueba({ paso: 'jugar' }),
      'Bota una carta. En tu primer turno de la ronda no puedes bajarte',
    ],
    [
      'recién bajado',
      vistaDePrueba({
        paso: 'jugar',
        jugadores: [
          { id: 'j1', nombre: 'Ana', cartas: 2, bajado: true, puntos: 0, rondasGanadas: 0 },
          { id: 'j2', nombre: 'Beto', cartas: 12, bajado: false, puntos: 0, rondasGanadas: 0 },
        ],
      }),
      'Bota una carta para terminar tu turno',
    ],
    ['entre rondas', vistaDePrueba({ fase: { tipo: 'ronda_terminada', ganadorId: 'j2' } }), ''],
  ])('pista %s', (_caso, vistaCaso, pista) => {
    expect(pistaDeAccion(vistaCaso)).toBe(pista);
  });

  it('explica por qué los grupos no sirven para bajarse', () => {
    const contrato = { trios: 2, escalas: 0 };
    expect(motivoBajada({ ok: true, combinaciones: [] }, contrato)).toBe('');
    expect(
      motivoBajada({ ok: false, error: 'CONTRATO_INCOMPLETO', trios: 0, escalas: 0 }, contrato),
    ).toBe('Arma los grupos del contrato: 2 tríos');
    expect(
      motivoBajada({ ok: false, error: 'CONTRATO_INCOMPLETO', trios: 1, escalas: 1 }, contrato),
    ).toBe('Tus grupos forman 1 trío y 1 escala; la ronda pide 2 tríos');
    expect(motivoBajada({ ok: false, error: 'COMBINACION_INVALIDA', grupo: 1 }, contrato)).toBe(
      'El grupo 2 no es un trío de 3 cartas ni una escala de 4',
    );
  });
});
