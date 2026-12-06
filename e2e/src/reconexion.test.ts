import { describe, expect, inject, it } from 'vitest';
import {
  cerrarMesa,
  crearMesa,
  decidir,
  empezar,
  enTurno,
  jugar,
  pausarTras,
  problemasAlTerminar,
  reanudar,
  reconectar,
  sincronizar,
  vistaDesde,
} from './mesa.js';

describe('resiliencia por red', () => {
  it(
    'con una acción de versión vieja y un jugador que se desconecta a mitad de ronda y vuelve con su token, la partida termina normalmente',
    { timeout: 90_000 },
    async () => {
      const mesa = await crearMesa(inject('url'), ['Ana', 'Beto', 'Caro']);
      try {
        await empezar(mesa);
        const primero = enTurno(mesa);
        const inicial = primero.vista!;
        expect(
          await primero.cliente.emitWithAck('partida:accion', {
            version: inicial.version,
            accion: decidir(inicial)!,
          }),
        ).toEqual({ ok: true });
        await Promise.all(mesa.jugadores.map((j) => vistaDesde(j, inicial.version + 1)));

        const reenviada = new Promise<number>((resolve) =>
          primero.cliente.once('partida:vista', (vista) => resolve(vista.version)),
        );
        expect(
          await primero.cliente.emitWithAck('partida:accion', {
            version: inicial.version,
            accion: { tipo: 'robar_mazo' },
          }),
        ).toEqual({ ok: false, error: 'VERSION_DESACTUALIZADA' });
        expect(await reenviada).toBe(inicial.version + 1);

        const pausa = pausarTras(mesa, 40);
        const partida = jugar(mesa);
        await pausa;
        await sincronizar(mesa);

        const ausente = mesa.jugadores.find((j) => j.vista?.turnoDe !== j.jugadorId)!;
        const antes = ausente.vista!;
        const testigo = mesa.jugadores.find((j) => j !== ausente)!;
        const avisos: string[] = [];
        testigo.cliente.on('jugador:desconectado', ({ jugadorId }) =>
          avisos.push(`desconectado ${jugadorId}`),
        );
        testigo.cliente.on('jugador:reconectado', ({ jugadorId }) =>
          avisos.push(`reconectado ${jugadorId}`),
        );
        const salida = new Promise((resolve) =>
          testigo.cliente.once('jugador:desconectado', resolve),
        );

        const vista = await reconectar(mesa, ausente, salida, 500);
        await sincronizar(mesa);

        expect(vista.mano).toEqual(antes.mano);
        expect(vista.juegos).toEqual(antes.juegos);
        expect(vista.ronda).toBe(antes.ronda);
        expect(avisos).toEqual([
          `desconectado ${ausente.jugadorId}`,
          `reconectado ${ausente.jugadorId}`,
        ]);

        reanudar(mesa);
        await partida;
        expect(problemasAlTerminar(mesa)).toEqual([]);
      } finally {
        cerrarMesa(mesa);
      }
    },
  );

  it(
    'si quien tiene el turno se desconecta, el servidor roba y bota por él y la partida sigue',
    { timeout: 90_000 },
    async () => {
      const mesa = await crearMesa(inject('url'), ['Ana', 'Beto']);
      mesa.permitirAutomaticas = true;
      try {
        await empezar(mesa);
        const pausa = pausarTras(mesa, 10);
        const partida = jugar(mesa);
        await pausa;
        await sincronizar(mesa);

        const actor = enTurno(mesa);
        const testigo = mesa.jugadores.find((j) => j !== actor)!;
        const version = testigo.vista!.version;
        const automaticas: string[][] = [];
        testigo.cliente.on('partida:eventos', ({ eventos, automatica }) => {
          if (automatica) automaticas.push(eventos.map((e) => e.tipo));
        });
        const salida = new Promise((resolve) =>
          testigo.cliente.once('jugador:desconectado', resolve),
        );
        const robo = actor.vista!.paso === 'robar' ? [['robo_mazo']] : [];

        const vista = await reconectar(mesa, actor, salida, 20_500);
        await sincronizar(mesa);

        expect(automaticas).toEqual([...robo, ['boto', 'turno']]);
        expect(vista.version).toBeGreaterThan(version);
        expect(vista.turnoDe).toBe(testigo.jugadorId);

        reanudar(mesa);
        await partida;
        expect(problemasAlTerminar(mesa)).toEqual([]);
      } finally {
        cerrarMesa(mesa);
      }
    },
  );
});
