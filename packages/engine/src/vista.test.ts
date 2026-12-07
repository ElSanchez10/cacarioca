import { describe, expect, it } from 'vitest';
import { aplicar } from './aplicar.js';
import { cartas, estadoDePrueba } from './cartas.prueba.js';
import { formarTrio } from './combinaciones.js';
import { iniciarPartida } from './partida.js';
import type { Estado } from './tipos.js';
import { vistaPara } from './vista.js';

function partida(): Estado {
  const resultado = iniciarPartida({
    jugadores: [
      { id: 'a', nombre: 'Ana' },
      { id: 'b', nombre: 'Beto' },
      { id: 'c', nombre: 'Caro' },
    ],
    semilla: '2026',
  });
  if (!resultado.ok) throw new Error(resultado.error);
  return resultado.valor;
}

function vista(estado: Estado, jugadorId: string) {
  const resultado = vistaPara(estado, jugadorId);
  if (!resultado.ok) throw new Error(resultado.error);
  return resultado.valor;
}

describe('vistaPara', () => {
  const estado = partida();

  it('muestra la ronda, el contrato, el turno, el pozo y el tamaño del mazo', () => {
    expect(vista(estado, 'b')).toMatchObject({
      version: 0,
      fase: { tipo: 'jugando' },
      ronda: 1,
      contrato: { trios: 2, escalas: 0 },
      jugadorId: 'b',
      turnoDe: 'a',
      pozo: estado.pozo.at(-1),
      cartasMazo: estado.mazo.length,
      cartasPozo: 1,
      juegos: [],
    });
  });

  it('muestra la mano propia y de los demás solo cuántas cartas tienen', () => {
    const deBeto = vista(estado, 'b');

    expect(deBeto.mano).toEqual(estado.jugadores[1]?.mano);
    expect(deBeto.jugadores).toEqual([
      { id: 'a', nombre: 'Ana', cartas: 12, bajado: false, puntos: 0, rondasGanadas: 0 },
      { id: 'b', nombre: 'Beto', cartas: 12, bajado: false, puntos: 0, rondasGanadas: 0 },
      { id: 'c', nombre: 'Caro', cartas: 12, bajado: false, puntos: 0, rondasGanadas: 0 },
    ]);
  });

  it('no contiene ninguna carta de otra mano ni del mazo', () => {
    const texto = JSON.stringify(vista(estado, 'b'));
    const ocultas = [
      ...estado.mazo,
      ...estado.jugadores.filter((j) => j.id !== 'b').flatMap((j) => j.mano),
    ];

    for (const carta of ocultas) expect(texto).not.toContain(`"${carta.id}"`);
  });

  it('rechaza a quien no juega la partida', () => {
    expect(vistaPara(estado, 'x')).toEqual({ ok: false, error: 'JUGADOR_NO_EXISTE' });
  });

  it('informa qué puede hacer quien tiene el turno y nada a los demás', () => {
    expect(vista(estado, 'a')).toMatchObject({
      paso: 'robar',
      puedeRobarMazo: true,
      puedeRobarPozo: true,
      puedeBajarse: false,
      puedeAcomodar: false,
      puedeBotar: false,
    });
    expect(vista(estado, 'b')).toMatchObject({
      puedeRobarMazo: false,
      puedeRobarPozo: false,
      puedeBotar: false,
    });
  });

  it('a quien ya se bajó no le ofrece robar del pozo', () => {
    const bajado = estadoDePrueba(
      {},
      { pozo: cartas('3♠ 9♥') },
      { a: { bajado: true, turnos: 2 } },
    );
    expect(vista(bajado, 'a')).toMatchObject({ puedeRobarMazo: true, puedeRobarPozo: false });
  });

  it('si puede bajarse, ofrece una bajada que el motor acepta', () => {
    const lista = estadoDePrueba(
      { a: '7♠ 7♥ 7♦ K♣ K♦ 🃏 2♠' },
      { paso: 'jugar' },
      { a: { turnos: 1 } },
    );
    const { bajada } = vista(lista, 'a');

    expect(bajada?.map((g) => g.cartaIds.length)).toEqual([3, 3]);
    expect(aplicar(lista, 'a', { tipo: 'bajarse', grupos: bajada ?? [] }).ok).toBe(true);
    expect(
      vista(estadoDePrueba({ a: '7♠ 7♥ 8♦ 2♠' }, { paso: 'jugar' }, { a: { turnos: 1 } }), 'a')
        .bajada,
    ).toBeNull();
    expect(vista(lista, 'b').bajada).toBeNull();
  });

  it('tras robar, en su segundo turno, puede bajarse y botar', () => {
    const listo = estadoDePrueba({}, { paso: 'jugar' }, { a: { turnos: 1 } });
    expect(vista(listo, 'a')).toMatchObject({
      puedeRobarMazo: false,
      puedeBajarse: true,
      puedeBotar: true,
    });
    const primerTurno = estadoDePrueba({}, { paso: 'jugar' });
    expect(vista(primerTurno, 'a').puedeBajarse).toBe(false);
  });

  it('lista dónde cabe cada carta solo si puede acomodar, y coincide con lo que acepta el motor', () => {
    const trio = formarTrio(cartas('7♠ 7♥ 7♦'));
    if (!trio) throw new Error('trío inválido');
    const juegos = [{ ...trio, id: 't', jugadorId: 'b' }];
    const bajada = estadoDePrueba(
      { a: '7♣ 🃏 9♠' },
      { paso: 'jugar', juegos },
      { a: { bajado: true, turnos: 2 } },
    );
    const { acomodos, mano } = vista(bajada, 'a');

    expect(acomodos).toEqual([
      { cartaId: mano[0]?.id, juegoId: 't', punta: null },
      { cartaId: mano[1]?.id, juegoId: 't', punta: null },
    ]);
    for (const carta of mano) {
      const acepta = aplicar(bajada, 'a', { tipo: 'acomodar', cartaId: carta.id, juegoId: 't' }).ok;
      expect(acepta).toBe(acomodos.some((a) => a.cartaId === carta.id));
    }
    expect(vista({ ...bajada, bajoEsteTurno: true }, 'a').acomodos).toEqual([]);
  });
});
