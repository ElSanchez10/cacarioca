import type { Carta, Estado, Evento, VistaPublica } from '@cacarioca/engine';
import {
  MAXIMO_JUGADORES,
  OPCIONES_SALA_POR_DEFECTO,
  type ClientToServerEvents,
  type ServerToClientEvents,
  type VistaSala,
} from '@cacarioca/shared';
import type { AddressInfo } from 'node:net';
import { io as conectar, type Socket } from 'socket.io-client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { crearServidor, type OpcionesServidor } from '../app.js';
import type { Reloj } from '../reloj.js';
import { aUnPasoDeCerrarRonda, aUnPasoDelFinal } from './partida.prueba.js';
import type { RegistroSalas } from './registro.js';

type Cliente = Socket<ServerToClientEvents, ClientToServerEvents>;

type RelojFalso = Reloj & {
  /** Avanza el tiempo y ejecuta en orden lo que vence. */
  avanzar(ms: number): void;
  /** Cantidad de temporizadores sin ejecutar ni cancelar. */
  pendientes(): number;
};

function crearRelojFalso(): RelojFalso {
  let ahora = 0;
  let siguiente = 0;
  const pendientes = new Map<number, { vence: number; accion: () => void }>();
  return {
    ahora: () => ahora,
    programar(ms, accion) {
      const id = siguiente++;
      pendientes.set(id, { vence: ahora + ms, accion });
      return () => pendientes.delete(id);
    },
    avanzar(ms) {
      const fin = ahora + ms;
      for (;;) {
        let proxima: [number, { vence: number; accion: () => void }] | undefined;
        for (const entrada of pendientes) {
          if (entrada[1].vence <= fin && (!proxima || entrada[1].vence < proxima[1].vence)) {
            proxima = entrada;
          }
        }
        if (!proxima) break;
        pendientes.delete(proxima[0]);
        ahora = proxima[1].vence;
        proxima[1].accion();
      }
      ahora = fin;
    },
    pendientes: () => pendientes.size,
  };
}

describe('salas por Socket.IO', () => {
  let base = '';
  let salas: RegistroSalas;
  let reloj: RelojFalso;
  const clientes: Socket[] = [];
  let cerrar: (() => Promise<void>) | undefined;

  afterEach(async () => {
    for (const cliente of clientes.splice(0)) cliente.disconnect();
    await cerrar?.();
    cerrar = undefined;
    vi.restoreAllMocks();
  });

  async function iniciar(opciones: OpcionesServidor = {}): Promise<void> {
    reloj = crearRelojFalso();
    const servidor = crearServidor({
      reloj,
      ...opciones,
      tiempos: { gracia: 0, ...opciones.tiempos },
    });
    salas = servidor.salas;
    cerrar = () => new Promise<void>((resolve) => servidor.io.close(() => resolve()));
    await new Promise<void>((resolve) => servidor.servidorHttp.listen(0, resolve));
    const { port } = servidor.servidorHttp.address() as AddressInfo;
    base = `http://localhost:${port}`;
  }

  async function nuevoCliente(): Promise<Cliente> {
    const cliente: Cliente = conectar(base, { transports: ['websocket'], forceNew: true });
    clientes.push(cliente);
    await new Promise<void>((resolve) => cliente.once('connect', resolve));
    return cliente;
  }

  /** Cliente sin tipos, para mandar datos que el contrato no permite. */
  async function clienteCrudo(): Promise<Socket> {
    return (await nuevoCliente()) as unknown as Socket;
  }

  function proximoEstado(cliente: Cliente): Promise<VistaSala> {
    return new Promise((resolve) => cliente.once('sala:estado', resolve));
  }

  /** Espera el primer estado que cumpla la condición, ignorando los anteriores. */
  function estadoDonde(
    cliente: Cliente,
    cumple: (vista: VistaSala) => boolean,
  ): Promise<VistaSala> {
    return new Promise((resolve) => {
      const revisar = (vista: VistaSala) => {
        if (!cumple(vista)) return;
        cliente.off('sala:estado', revisar);
        resolve(vista);
      };
      cliente.on('sala:estado', revisar);
    });
  }

  /**
   * Ida y vuelta por la conexión del cliente: lo que el servidor le haya enviado antes ya llegó
   * cuando vuelve la respuesta.
   */
  async function sincronizar(cliente: Cliente): Promise<void> {
    await (cliente as unknown as Socket).emitWithAck('sincronizar');
  }

  async function crearSala(nombre: string) {
    const cliente = await nuevoCliente();
    const estado = proximoEstado(cliente);
    const respuesta = await cliente.emitWithAck('sala:crear', { nombre });
    if (!respuesta.ok) throw new Error(respuesta.error);
    await estado;
    return { cliente, ...respuesta };
  }

  it('al crear una sala responde código, token e id y difunde el estado con el creador como anfitrión', async () => {
    await iniciar();
    const cliente = await nuevoCliente();
    const estado = proximoEstado(cliente);

    const historial = new Promise((resolve) => cliente.once('chat:historial', resolve));
    const respuesta = await cliente.emitWithAck('sala:crear', { nombre: '  Ana ' });

    expect(respuesta).toEqual({
      ok: true,
      codigo: expect.stringMatching(/^[A-HJ-NP-Z2-9]{5}$/),
      token: expect.any(String),
      jugadorId: expect.any(String),
    });
    if (!respuesta.ok) return;
    expect(respuesta.token).not.toBe(respuesta.jugadorId);
    expect(await historial).toEqual([]);
    expect(await estado).toEqual({
      codigo: respuesta.codigo,
      anfitrionId: respuesta.jugadorId,
      enPartida: false,
      opciones: OPCIONES_SALA_POR_DEFECTO,
      revancha: null,
      jugadores: [{ id: respuesta.jugadorId, nombre: 'Ana', conectado: true }],
    });
  });

  it('cuando otro se une, todos reciben el estado con ambos jugadores', async () => {
    await iniciar();
    const ana = await crearSala('Ana');
    const beto = await nuevoCliente();
    const estadoAna = proximoEstado(ana.cliente);
    const estadoBeto = proximoEstado(beto);

    const respuesta = await beto.emitWithAck('sala:unirse', {
      codigo: ` ${ana.codigo.toLowerCase()} `,
      nombre: 'Beto',
    });

    expect(respuesta).toMatchObject({ ok: true, codigo: ana.codigo });
    if (!respuesta.ok) return;
    const esperado: VistaSala = {
      codigo: ana.codigo,
      anfitrionId: ana.jugadorId,
      enPartida: false,
      opciones: OPCIONES_SALA_POR_DEFECTO,
      revancha: null,
      jugadores: [
        { id: ana.jugadorId, nombre: 'Ana', conectado: true },
        { id: respuesta.jugadorId, nombre: 'Beto', conectado: true },
      ],
    };
    expect(await estadoAna).toEqual(esperado);
    expect(await estadoBeto).toEqual(esperado);
  });

  it('rechaza un código inexistente, una sala llena y un nombre repetido', async () => {
    await iniciar();
    const ana = await crearSala('Ana');
    const otro = await nuevoCliente();

    expect(await otro.emitWithAck('sala:unirse', { codigo: 'ZZZZZ', nombre: 'Beto' })).toEqual({
      ok: false,
      error: 'SALA_NO_EXISTE',
    });
    expect(await otro.emitWithAck('sala:unirse', { codigo: ana.codigo, nombre: 'aNA' })).toEqual({
      ok: false,
      error: 'NOMBRE_EN_USO',
    });
    for (let i = 1; i < MAXIMO_JUGADORES; i++) {
      const cliente = await nuevoCliente();
      const respuesta = await cliente.emitWithAck('sala:unirse', {
        codigo: ana.codigo,
        nombre: `j${i}`,
      });
      expect(respuesta.ok).toBe(true);
    }
    expect(await otro.emitWithAck('sala:unirse', { codigo: ana.codigo, nombre: 'Beto' })).toEqual({
      ok: false,
      error: 'SALA_LLENA',
    });
  });

  it('responde PAYLOAD_INVALIDO a datos con forma inválida y sigue operando', async () => {
    await iniciar();
    const cliente = await clienteCrudo();
    const invalidos: [string, ...unknown[]][] = [
      ['sala:crear', { nombre: 42 }],
      ['sala:crear', { nombre: '   ' }],
      ['sala:crear', { nombre: 'x'.repeat(17) }],
      ['sala:crear'],
      ['sala:crear', { nombre: 'Ana' }, 'de más'],
      ['sala:unirse', { codigo: 'AB0DE', nombre: 'Ana' }],
      ['sala:unirse', { codigo: 'ABCDEF', nombre: 'Ana' }],
      ['sala:reconectar', { codigo: 'ABCDE' }],
      ['sala:reconectar', { codigo: 'ABCDE', token: '' }],
      ['sala:salir', { algo: 1 }],
      ['partida:iniciar', { algo: 1 }],
      ['partida:accion'],
      ['partida:accion', {}],
      ['partida:accion', { version: 0, accion: { tipo: 'robar' } }, 'de más'],
      ['evento:desconocido', {}],
      ['toString', {}],
      ['constructor', {}],
      ['__proto__', {}],
    ];

    for (const [evento, ...argumentos] of invalidos) {
      expect(await cliente.emitWithAck(evento, ...argumentos)).toEqual({
        ok: false,
        error: 'PAYLOAD_INVALIDO',
      });
    }
    expect(salas.cantidad()).toBe(0);
    expect(await cliente.emitWithAck('sala:crear', { nombre: 'Ana' })).toMatchObject({ ok: true });
  });

  it('descarta los eventos que llegan sin función de respuesta', async () => {
    await iniciar();
    const cliente = await clienteCrudo();

    cliente.emit('sala:crear', { nombre: 'Ana' });

    expect(await cliente.emitWithAck('sala:salir')).toEqual({
      ok: false,
      error: 'NO_ESTAS_EN_SALA',
    });
    expect(salas.cantidad()).toBe(0);
  });

  it('no deja crear ni unirse a otra sala sin salir antes', async () => {
    await iniciar();
    const ana = await crearSala('Ana');
    const beto = await crearSala('Beto');

    expect(await ana.cliente.emitWithAck('sala:crear', { nombre: 'Ana' })).toEqual({
      ok: false,
      error: 'YA_EN_SALA',
    });
    expect(
      await ana.cliente.emitWithAck('sala:unirse', { codigo: beto.codigo, nombre: 'Ana' }),
    ).toEqual({ ok: false, error: 'YA_EN_SALA' });
    expect(salas.cantidad()).toBe(2);
  });

  it('si el anfitrión sale, el siguiente jugador pasa a ser anfitrión', async () => {
    await iniciar();
    const ana = await crearSala('Ana');
    const beto = await nuevoCliente();
    const unido = await beto.emitWithAck('sala:unirse', { codigo: ana.codigo, nombre: 'Beto' });
    if (!unido.ok) throw new Error(unido.error);
    const caro = await nuevoCliente();
    const estadoBeto = estadoDonde(beto, (vista) => vista.anfitrionId === unido.jugadorId);
    const estadoCaro = estadoDonde(caro, (vista) => vista.anfitrionId === unido.jugadorId);
    await caro.emitWithAck('sala:unirse', { codigo: ana.codigo, nombre: 'Caro' });

    expect(await ana.cliente.emitWithAck('sala:salir')).toEqual({ ok: true });

    const estado = await estadoBeto;
    expect(estado.anfitrionId).toBe(unido.jugadorId);
    expect(estado.jugadores.map((j) => j.nombre)).toEqual(['Beto', 'Caro']);
    expect(await estadoCaro).toEqual(estado);
    expect(await ana.cliente.emitWithAck('sala:salir')).toEqual({
      ok: false,
      error: 'NO_ESTAS_EN_SALA',
    });
  });

  it('el estado de una sala no llega a jugadores de otra sala', async () => {
    await iniciar();
    const ana = await crearSala('Ana');
    const beto = await crearSala('Beto');
    const recibidos: VistaSala[] = [];
    beto.cliente.on('sala:estado', (vista) => recibidos.push(vista));

    const caro = await nuevoCliente();
    await caro.emitWithAck('sala:unirse', { codigo: ana.codigo, nombre: 'Caro' });
    await beto.cliente.emitWithAck('sala:salir');

    expect(recibidos.filter((vista) => vista.codigo !== beto.codigo)).toEqual([]);
  });

  it('quien sale deja de recibir el estado de esa sala y puede crear otra', async () => {
    await iniciar();
    const ana = await crearSala('Ana');
    const beto = await nuevoCliente();
    const conBeto = estadoDonde(ana.cliente, (vista) => vista.jugadores.length === 2);
    await beto.emitWithAck('sala:unirse', { codigo: ana.codigo, nombre: 'Beto' });
    await conBeto;
    expect(await ana.cliente.emitWithAck('sala:salir')).toEqual({ ok: true });
    const recibidos: VistaSala[] = [];
    ana.cliente.on('sala:estado', (vista) => recibidos.push(vista));

    const caro = await nuevoCliente();
    await caro.emitWithAck('sala:unirse', { codigo: ana.codigo, nombre: 'Caro' });
    const nueva = await ana.cliente.emitWithAck('sala:crear', { nombre: 'Ana' });

    expect(nueva).toMatchObject({ ok: true });
    expect(recibidos.filter((vista) => vista.codigo === ana.codigo)).toEqual([]);
  });

  it('en la sala de espera, el asiento de quien se desconecta se reserva y sale si no vuelve a tiempo', async () => {
    await iniciar();
    const ana = await crearSala('Ana');
    const beto = await nuevoCliente();
    const unido = await beto.emitWithAck('sala:unirse', { codigo: ana.codigo, nombre: 'Beto' });
    if (!unido.ok) throw new Error(unido.error);
    const desconectados: unknown[] = [];
    beto.on('jugador:desconectado', (datos) => desconectados.push(datos));
    const reservado = estadoDonde(beto, (vista) => vista.jugadores[0]?.conectado === false);

    ana.cliente.disconnect();

    expect(await reservado).toEqual({
      codigo: ana.codigo,
      anfitrionId: ana.jugadorId,
      enPartida: false,
      opciones: OPCIONES_SALA_POR_DEFECTO,
      revancha: null,
      jugadores: [
        { id: ana.jugadorId, nombre: 'Ana', conectado: false },
        { id: unido.jugadorId, nombre: 'Beto', conectado: true },
      ],
    });
    expect(desconectados).toEqual([{ jugadorId: ana.jugadorId }]);
    const sinAna = estadoDonde(beto, (vista) => vista.jugadores.length === 1);
    reloj.avanzar(59_999);
    await sincronizar(beto);
    expect(salas.obtener(ana.codigo)?.jugadores).toHaveLength(2);

    reloj.avanzar(1);

    expect(await sinAna).toEqual({
      codigo: ana.codigo,
      anfitrionId: unido.jugadorId,
      enPartida: false,
      opciones: OPCIONES_SALA_POR_DEFECTO,
      revancha: null,
      jugadores: [{ id: unido.jugadorId, nombre: 'Beto', conectado: true }],
    });
  });

  it('quien pierde la conexión y vuelve dentro de la gracia no se anuncia como desconectado', async () => {
    await iniciar({ tiempos: { gracia: 8_000 } });
    const ana = await crearSala('Ana');
    const beto = await nuevoCliente();
    const unido = await beto.emitWithAck('sala:unirse', { codigo: ana.codigo, nombre: 'Beto' });
    if (!unido.ok) throw new Error(unido.error);
    const avisos: string[] = [];
    ana.cliente.on('jugador:desconectado', () => avisos.push('desconectado'));
    ana.cliente.on('jugador:reconectado', () => avisos.push('reconectado'));
    const antes = reloj.pendientes();

    beto.disconnect();
    await vi.waitFor(() => expect(reloj.pendientes()).toBe(antes + 1));
    reloj.avanzar(7_999);
    const otra = await nuevoCliente();
    const respuesta = await otra.emitWithAck('sala:reconectar', {
      codigo: ana.codigo,
      token: unido.token,
    });
    reloj.avanzar(60_000);
    await sincronizar(ana.cliente);

    expect(respuesta).toEqual(unido);
    expect(avisos).toEqual([]);
    expect(salas.obtener(ana.codigo)?.jugadores.map((j) => j.conectado)).toEqual([true, true]);
  });

  it('quien no vuelve dentro de la gracia queda desconectado al vencer', async () => {
    await iniciar({ tiempos: { gracia: 8_000 } });
    const ana = await crearSala('Ana');
    const beto = await nuevoCliente();
    const unido = await beto.emitWithAck('sala:unirse', { codigo: ana.codigo, nombre: 'Beto' });
    if (!unido.ok) throw new Error(unido.error);
    const desconectado = new Promise((resolve) =>
      ana.cliente.once('jugador:desconectado', resolve),
    );
    const antes = reloj.pendientes();

    beto.disconnect();
    await vi.waitFor(() => expect(reloj.pendientes()).toBe(antes + 1));
    reloj.avanzar(7_999);
    expect(salas.obtener(ana.codigo)?.jugadores[1]?.conectado).toBe(true);
    reloj.avanzar(1);

    expect(await desconectado).toEqual({ jugadorId: unido.jugadorId });
    expect(salas.obtener(ana.codigo)?.jugadores[1]?.conectado).toBe(false);
  });

  it('en la sala de espera, quien vuelve a tiempo conserva el asiento', async () => {
    await iniciar();
    const ana = await crearSala('Ana');
    const beto = await nuevoCliente();
    const unido = await beto.emitWithAck('sala:unirse', { codigo: ana.codigo, nombre: 'Beto' });
    if (!unido.ok) throw new Error(unido.error);
    const reconectados: unknown[] = [];
    ana.cliente.on('jugador:reconectado', (datos) => reconectados.push(datos));
    const reservado = estadoDonde(ana.cliente, (vista) => vista.jugadores[1]?.conectado === false);
    beto.disconnect();
    await reservado;
    reloj.avanzar(30_000);
    const otra = await nuevoCliente();
    const estado = proximoEstado(otra);

    const respuesta = await otra.emitWithAck('sala:reconectar', {
      codigo: ana.codigo.toLowerCase(),
      token: unido.token,
    });

    expect(respuesta).toEqual(unido);
    expect((await estado).jugadores).toEqual([
      { id: ana.jugadorId, nombre: 'Ana', conectado: true },
      { id: unido.jugadorId, nombre: 'Beto', conectado: true },
    ]);
    reloj.avanzar(60_000);
    await sincronizar(ana.cliente);
    expect(salas.obtener(ana.codigo)?.jugadores).toHaveLength(2);
    expect(reconectados).toEqual([{ jugadorId: unido.jugadorId }]);
  });

  it('reconectar con un token inválido responde SESION_INVALIDA', async () => {
    await iniciar();
    const ana = await crearSala('Ana');
    const otro = await crearSala('Beto');
    const cliente = await nuevoCliente();

    for (const token of ['no-es-un-token', ana.jugadorId, otro.token]) {
      expect(await cliente.emitWithAck('sala:reconectar', { codigo: ana.codigo, token })).toEqual({
        ok: false,
        error: 'SESION_INVALIDA',
      });
    }
    expect(
      await cliente.emitWithAck('sala:reconectar', { codigo: 'ZZZZZ', token: ana.token }),
    ).toEqual({ ok: false, error: 'SALA_NO_EXISTE' });
    expect(
      await otro.cliente.emitWithAck('sala:reconectar', { codigo: ana.codigo, token: ana.token }),
    ).toEqual({ ok: false, error: 'YA_EN_SALA' });
  });

  it('si el asiento se abre en otra conexión, la anterior queda fuera de la sala', async () => {
    await iniciar();
    const ana = await crearSala('Ana');
    const beto = await nuevoCliente();
    await beto.emitWithAck('sala:unirse', { codigo: ana.codigo, nombre: 'Beto' });
    await sincronizar(ana.cliente);
    const reconectados: unknown[] = [];
    const recibidos: VistaSala[] = [];
    beto.on('jugador:reconectado', (datos) => reconectados.push(datos));
    ana.cliente.on('sala:estado', (vista) => recibidos.push(vista));
    const reemplazada = new Promise<void>((resolve) =>
      ana.cliente.once('sesion:reemplazada', () => resolve()),
    );
    const nueva = await nuevoCliente();

    const respuesta = await nueva.emitWithAck('sala:reconectar', {
      codigo: ana.codigo,
      token: ana.token,
    });

    expect(respuesta).toMatchObject({ ok: true, jugadorId: ana.jugadorId });
    await reemplazada;
    await sincronizar(beto);
    expect(reconectados).toEqual([]);
    const conCaro = estadoDonde(nueva, (vista) => vista.jugadores.length === 3);
    await (await nuevoCliente()).emitWithAck('sala:unirse', { codigo: ana.codigo, nombre: 'Caro' });
    expect((await conCaro).jugadores[0]).toEqual({
      id: ana.jugadorId,
      nombre: 'Ana',
      conectado: true,
    });
    ana.cliente.disconnect();
    await sincronizar(nueva);
    expect(salas.obtener(ana.codigo)?.jugadores[0]?.conectado).toBe(true);
    expect(recibidos).toEqual([]);
  });

  it('elimina la sala tras 10 minutos sin mensajes de sus jugadores y avisa a los conectados', async () => {
    await iniciar();
    const ana = await crearSala('Ana');
    const cerrada = vi.fn();
    ana.cliente.on('sala:cerrada', cerrada);
    reloj.avanzar(9 * 60_000);
    expect(await ana.cliente.emitWithAck('partida:iniciar')).toEqual({
      ok: false,
      error: 'JUGADORES_INSUFICIENTES',
    });
    reloj.avanzar(10 * 60_000 - 1);
    await sincronizar(ana.cliente);
    expect(salas.obtener(ana.codigo)).toBeDefined();
    expect(cerrada).not.toHaveBeenCalled();

    reloj.avanzar(1);
    await sincronizar(ana.cliente);

    expect(salas.obtener(ana.codigo)).toBeUndefined();
    expect(cerrada).toHaveBeenCalledOnce();
    expect(await ana.cliente.emitWithAck('sala:salir')).toEqual({
      ok: false,
      error: 'NO_ESTAS_EN_SALA',
    });
  });

  it('crear la sala o volver a ella también cuenta como actividad', async () => {
    await iniciar();
    const ana = await crearSala('Ana');
    reloj.avanzar(5 * 60_000);
    ana.cliente.disconnect();
    await vi.waitFor(() => expect(salas.obtener(ana.codigo)?.jugadores[0]?.conectado).toBe(false));
    reloj.avanzar(50_000);
    const nueva = await nuevoCliente();
    await nueva.emitWithAck('sala:reconectar', { codigo: ana.codigo, token: ana.token });

    reloj.avanzar(10 * 60_000 - 1);
    expect(salas.obtener(ana.codigo)).toBeDefined();
    reloj.avanzar(1);

    expect(salas.obtener(ana.codigo)).toBeUndefined();
    expect(reloj.pendientes()).toBe(0);
  });

  it('una sala recién creada sin mensajes se elimina a los 10 minutos', async () => {
    await iniciar();
    const ana = await crearSala('Ana');

    reloj.avanzar(10 * 60_000 - 1);
    expect(salas.obtener(ana.codigo)).toBeDefined();
    reloj.avanzar(1);

    expect(salas.obtener(ana.codigo)).toBeUndefined();
  });

  it('elimina la sala cuando sale el último jugador', async () => {
    await iniciar();
    const ana = await crearSala('Ana');

    expect(await ana.cliente.emitWithAck('sala:salir')).toEqual({ ok: true });

    expect(salas.cantidad()).toBe(0);
    expect(reloj.pendientes()).toBe(0);
    const otro = await nuevoCliente();
    expect(await otro.emitWithAck('sala:unirse', { codigo: ana.codigo, nombre: 'Beto' })).toEqual({
      ok: false,
      error: 'SALA_NO_EXISTE',
    });
  });

  describe('partida', () => {
    interface Jugador {
      cliente: Cliente;
      jugadorId: string;
      token: string;
      /** Última vista recibida. */
      vista: VistaPublica | undefined;
    }

    async function unirse(codigo: string, nombre: string): Promise<Jugador> {
      const cliente = await nuevoCliente();
      const respuesta = await cliente.emitWithAck('sala:unirse', { codigo, nombre });
      if (!respuesta.ok) throw new Error(respuesta.error);
      return seguir(cliente, respuesta.jugadorId, respuesta.token);
    }

    function seguir(cliente: Cliente, jugadorId: string, token: string): Jugador {
      const jugador: Jugador = { cliente, jugadorId, token, vista: undefined };
      cliente.on('partida:vista', (vista) => {
        jugador.vista = vista;
      });
      return jugador;
    }

    /** Espera a que el jugador tenga una vista con al menos esa versión. */
    function vistaDesde(jugador: Jugador, version: number): Promise<VistaPublica> {
      return new Promise((resolve) => {
        const revisar = () => {
          if (!jugador.vista || jugador.vista.version < version) return;
          jugador.cliente.off('partida:vista', revisar);
          resolve(jugador.vista);
        };
        jugador.cliente.on('partida:vista', revisar);
        revisar();
      });
    }

    /** Sala con los nombres dados (el primero es el anfitrión), aún sin partida. */
    async function mesa(...nombres: string[]): Promise<{ codigo: string; jugadores: Jugador[] }> {
      const [anfitrion = 'Ana', ...resto] = nombres;
      const creada = await crearSala(anfitrion);
      const jugadores = [seguir(creada.cliente, creada.jugadorId, creada.token)];
      for (const nombre of resto) jugadores.push(await unirse(creada.codigo, nombre));
      return { codigo: creada.codigo, jugadores };
    }

    /** Inicia la partida y espera la primera vista y el primer temporizador de todos. */
    async function empezar(jugadores: Jugador[]): Promise<VistaPublica[]> {
      const [anfitrion] = jugadores;
      if (!anfitrion) throw new Error('mesa vacía');
      expect(await anfitrion.cliente.emitWithAck('partida:iniciar')).toEqual({ ok: true });
      const vistas = await Promise.all(jugadores.map((jugador) => vistaDesde(jugador, 0)));
      for (const { cliente } of jugadores) await sincronizar(cliente);
      return vistas;
    }

    function enTurno(jugadores: Jugador[], vista: VistaPublica): Jugador {
      const jugador = jugadores.find((j) => j.jugadorId === vista.turnoDe);
      if (!jugador) throw new Error('turno sin jugador');
      return jugador;
    }

    /** Quien juega después de `jugador`; el orden de juego rota el de la sala. */
    function siguiente(jugadores: Jugador[], jugador: Jugador): Jugador {
      const indice = jugadores.indexOf(jugador);
      return jugadores[(indice + 1) % jugadores.length]!;
    }

    /** Cambia la partida de la sala en el servidor; devuelve la versión de la partida. */
    function forzar(codigo: string, cambiar: (partida: Estado) => Estado): number {
      const sala = salas.obtener(codigo)!;
      sala.partida = cambiar(sala.partida!);
      return sala.partida.version;
    }

    /** Primera carta normal de la mano, que siempre se puede botar. */
    function cartaNormal(mano: readonly Carta[]): Carta {
      const carta = mano.find((c) => c.tipo === 'normal');
      if (!carta) throw new Error('mano sin cartas normales');
      return carta;
    }

    it('solo el anfitrión inicia y hacen falta al menos 2 jugadores', async () => {
      await iniciar();
      const solo = await crearSala('Ana');
      expect(await solo.cliente.emitWithAck('partida:iniciar')).toEqual({
        ok: false,
        error: 'JUGADORES_INSUFICIENTES',
      });

      const beto = await unirse(solo.codigo, 'Beto');
      expect(await beto.cliente.emitWithAck('partida:iniciar')).toEqual({
        ok: false,
        error: 'SOLO_ANFITRION',
      });

      const afuera = await nuevoCliente();
      expect(await afuera.emitWithAck('partida:iniciar')).toEqual({
        ok: false,
        error: 'NO_ESTAS_EN_SALA',
      });
      expect(salas.obtener(solo.codigo)?.partida).toBeNull();
    });

    it('al iniciar, cada jugador recibe su propia vista', async () => {
      await iniciar();
      const { jugadores } = await mesa('Ana', 'Beto', 'Caro');
      const enPartida = estadoDonde(jugadores[1]!.cliente, (vista) => vista.enPartida);

      const vistas = await empezar(jugadores);

      expect((await enPartida).enPartida).toBe(true);
      for (const [i, vista] of vistas.entries()) {
        expect(vista.jugadorId).toBe(jugadores[i]?.jugadorId);
        expect(vista.jugadores.map((j) => j.nombre)).toEqual(['Beto', 'Caro', 'Ana']);
      }
    });

    it('no deja unirse mientras se juega una partida', async () => {
      await iniciar();
      const { codigo, jugadores } = await mesa('Ana', 'Beto');
      await empezar(jugadores);

      const caro = await nuevoCliente();
      expect(await caro.emitWithAck('sala:unirse', { codigo, nombre: 'Caro' })).toEqual({
        ok: false,
        error: 'PARTIDA_EN_CURSO',
      });
      expect(await jugadores[0]!.cliente.emitWithAck('partida:iniciar')).toEqual({
        ok: false,
        error: 'PARTIDA_EN_CURSO',
      });
    });

    it('al iniciar, el anfitrión recibe la respuesta, luego el estado de la sala y luego su vista', async () => {
      await iniciar();
      const { jugadores } = await mesa('Ana', 'Beto');
      const [ana] = jugadores;
      await sincronizar(ana!.cliente);
      const orden: string[] = [];
      ana!.cliente.on('sala:estado', () => orden.push('sala'));
      ana!.cliente.on('partida:vista', () => orden.push('vista'));

      ana!.cliente.emit('partida:iniciar', (respuesta) =>
        orden.push(respuesta.ok ? 'respuesta' : respuesta.error),
      );
      await vistaDesde(ana!, 0);

      expect(orden).toEqual(['respuesta', 'sala', 'vista']);
    });

    it('responde PAYLOAD_INVALIDO a acciones con forma inválida sin tocar la partida', async () => {
      await iniciar();
      const { codigo, jugadores } = await mesa('Ana', 'Beto');
      const [vista] = await empezar(jugadores);
      const cliente = jugadores[0]!.cliente as unknown as Socket;
      const invalidos: unknown[] = [
        { version: vista!.version },
        { version: -1, accion: { tipo: 'robar_mazo' } },
        { version: 0.5, accion: { tipo: 'robar_mazo' } },
        { version: '0', accion: { tipo: 'robar_mazo' } },
        { version: vista!.version, accion: { tipo: 'trampa' } },
        { version: vista!.version, accion: { tipo: 'bajarse', grupos: [] } },
        {
          version: vista!.version,
          accion: { tipo: 'acomodar', cartaId: 'x', juegoId: 'y', punta: 'medio' },
        },
      ];

      for (const datos of invalidos) {
        expect(await cliente.emitWithAck('partida:accion', datos)).toEqual({
          ok: false,
          error: 'PAYLOAD_INVALIDO',
        });
      }
      expect(salas.obtener(codigo)?.partida?.version).toBe(vista!.version);
    });

    it('si alguien sale en plena partida, se cancela y la sala vuelve a la espera', async () => {
      await iniciar();
      const { codigo, jugadores } = await mesa('Ana', 'Beto', 'Caro');
      await empezar(jugadores);
      const [ana, beto, caro] = jugadores;
      const cancelada = new Promise((resolve) => ana!.cliente.once('partida:cancelada', resolve));
      const espera = estadoDonde(caro!.cliente, (vista) => !vista.enPartida);

      expect(await beto!.cliente.emitWithAck('sala:salir')).toEqual({ ok: true });

      expect(await cancelada).toEqual({ jugadorId: beto!.jugadorId });
      expect((await espera).jugadores.map((j) => j.nombre)).toEqual(['Ana', 'Caro']);
      expect(salas.obtener(codigo)?.partida).toBeNull();
      expect(await ana!.cliente.emitWithAck('partida:iniciar')).toEqual({ ok: true });
    });

    it('quien se desconecta en plena partida y vuelve con su token recupera su asiento y su vista', async () => {
      await iniciar();
      const { codigo, jugadores } = await mesa('Ana', 'Beto');
      await empezar(jugadores);
      const [ana, beto] = jugadores;
      const anterior = beto!.vista;
      const desconectado = new Promise((resolve) =>
        ana!.cliente.once('jugador:desconectado', resolve),
      );
      const reservado = estadoDonde(ana!.cliente, (v) => v.jugadores[1]?.conectado === false);
      const cancelada = vi.fn();
      ana!.cliente.on('partida:cancelada', cancelada);

      beto!.cliente.disconnect();

      expect(await desconectado).toEqual({ jugadorId: beto!.jugadorId });
      expect((await reservado).enPartida).toBe(true);
      const nueva = await nuevoCliente();
      const reconectado = new Promise((resolve) =>
        ana!.cliente.once('jugador:reconectado', resolve),
      );
      const vista = new Promise<VistaPublica>((resolve) => nueva.once('partida:vista', resolve));
      const respuesta = await nueva.emitWithAck('sala:reconectar', { codigo, token: beto!.token });

      expect(respuesta).toEqual({
        ok: true,
        codigo,
        token: beto!.token,
        jugadorId: beto!.jugadorId,
      });
      expect(await reconectado).toEqual({ jugadorId: beto!.jugadorId });
      expect(await vista).toEqual(anterior);
      expect(cancelada).not.toHaveBeenCalled();
      expect(salas.obtener(codigo)?.partida).not.toBeNull();
    });

    describe('acciones', () => {
      it('de dos acciones con la misma versión se aplica una y la otra recibe VERSION_DESACTUALIZADA', async () => {
        await iniciar({ semilla: () => 'versiones' });
        const { codigo, jugadores } = await mesa('Ana', 'Beto');
        const [vista] = await empezar(jugadores);
        const actor = enTurno(jugadores, vista!);
        const version = vista!.version;
        const vistasDelActor: VistaPublica[] = [];
        actor.cliente.on('partida:vista', (v) => vistasDelActor.push(v));

        const respuestas = await Promise.all([
          actor.cliente.emitWithAck('partida:accion', { version, accion: { tipo: 'robar_mazo' } }),
          actor.cliente.emitWithAck('partida:accion', { version, accion: { tipo: 'robar_mazo' } }),
        ]);

        expect(respuestas).toEqual([{ ok: true }, { ok: false, error: 'VERSION_DESACTUALIZADA' }]);
        await sincronizar(actor.cliente);
        expect(salas.obtener(codigo)?.partida?.version).toBe(version + 1);
        expect(vistasDelActor.map((v) => v.version)).toEqual([version + 1, version + 1]);
      });

      it('el robo del mazo de otro jugador llega como evento sin la carta', async () => {
        await iniciar({ semilla: () => 'robo' });
        const { jugadores } = await mesa('Ana', 'Beto');
        const [vista] = await empezar(jugadores);
        const actor = enTurno(jugadores, vista!);
        const testigo = siguiente(jugadores, actor);
        const historial: string[] = [];
        testigo.cliente.on('partida:eventos', ({ version }) =>
          historial.push(`eventos@${version}`),
        );
        testigo.cliente.on('partida:vista', ({ version }) => historial.push(`vista@${version}`));
        const eventos = new Promise<readonly Evento[]>((resolve) =>
          testigo.cliente.once('partida:eventos', (datos) => resolve(datos.eventos)),
        );

        const respuesta = await actor.cliente.emitWithAck('partida:accion', {
          version: vista!.version,
          accion: { tipo: 'robar_mazo' },
        });

        expect(respuesta).toEqual({ ok: true });
        const recibidos = await eventos;
        expect(recibidos).toEqual([{ tipo: 'robo_mazo', jugadorId: actor.jugadorId }]);
        const robada = (await vistaDesde(actor, vista!.version + 1)).mano.at(-1)!;
        expect(vista!.mano.some((c) => c.id === robada.id)).toBe(false);
        const vistaTestigo = await vistaDesde(testigo, vista!.version + 1);
        expect(JSON.stringify(vistaTestigo)).not.toContain(`"${robada.id}"`);
        expect(vistaTestigo.jugadores.find((j) => j.id === actor.jugadorId)?.cartas).toBe(13);
        expect(historial).toEqual([`eventos@${vista!.version + 1}`, `vista@${vista!.version + 1}`]);
      });

      it('cuando uno se baja, el otro recibe la vista con los juegos en la mesa', async () => {
        await iniciar({ semilla: () => 'bajada' });
        const { codigo, jugadores } = await mesa('Ana', 'Beto');
        const [vista] = await empezar(jugadores);
        const actor = enTurno(jugadores, vista!);
        const testigo = siguiente(jugadores, actor);
        const mano: Carta[] = [
          { id: 'picas-7-1', tipo: 'normal', palo: 'picas', numero: 7 },
          { id: 'corazones-7-1', tipo: 'normal', palo: 'corazones', numero: 7 },
          { id: 'diamantes-7-1', tipo: 'normal', palo: 'diamantes', numero: 7 },
          { id: 'picas-13-1', tipo: 'normal', palo: 'picas', numero: 13 },
          { id: 'treboles-13-1', tipo: 'normal', palo: 'treboles', numero: 13 },
          { id: 'comodin-1', tipo: 'comodin' },
          { id: 'picas-2-1', tipo: 'normal', palo: 'picas', numero: 2 },
        ];
        const version = forzar(codigo, (partida) => ({
          ...partida,
          paso: 'jugar',
          jugadores: partida.jugadores.map((j) =>
            j.id === actor.jugadorId ? { ...j, mano, turnos: 1 } : j,
          ),
        }));

        const respuesta = await actor.cliente.emitWithAck('partida:accion', {
          version,
          accion: {
            tipo: 'bajarse',
            grupos: [
              { cartaIds: ['picas-7-1', 'corazones-7-1', 'diamantes-7-1'] },
              { cartaIds: ['picas-13-1', 'treboles-13-1', 'comodin-1'] },
            ],
          },
        });

        expect(respuesta).toEqual({ ok: true });
        const deTestigo = await vistaDesde(testigo, version + 1);
        expect(deTestigo.juegos.map((j) => [j.tipo, j.jugadorId, j.cartas.length])).toEqual([
          ['trio', actor.jugadorId, 3],
          ['trio', actor.jugadorId, 3],
        ]);
        expect(deTestigo.jugadores.find((j) => j.id === actor.jugadorId)).toMatchObject({
          cartas: 1,
          bajado: true,
        });
      });

      it('los eventos y las vistas de una partida no llegan a otra sala', async () => {
        await iniciar({ semilla: () => 'aislada' });
        const { jugadores } = await mesa('Ana', 'Beto');
        const otra = await mesa('Caro', 'Dani');
        const recibidos: unknown[] = [];
        for (const { cliente } of otra.jugadores) {
          cliente.on('partida:vista', (v) => recibidos.push(v));
          cliente.on('partida:eventos', (e) => recibidos.push(e));
        }
        const [vista] = await empezar(jugadores);

        const respuesta = await enTurno(jugadores, vista!).cliente.emitWithAck('partida:accion', {
          version: vista!.version,
          accion: { tipo: 'robar_mazo' },
        });
        expect(respuesta).toEqual({ ok: true });
        for (const { cliente } of otra.jugadores) await sincronizar(cliente);

        expect(recibidos).toEqual([]);
      });

      it('cada partida reparte según la semilla del servidor', async () => {
        const semillas = ['misma', 'misma', 'otra'];
        await iniciar({ semilla: () => semillas.shift() ?? '' });
        const manos: string[][] = [];

        for (const nombres of [
          ['Ana', 'Beto'],
          ['Caro', 'Dani'],
          ['Eli', 'Fede'],
        ]) {
          const { jugadores } = await mesa(...nombres);
          const [vista] = await empezar(jugadores);
          manos.push(vista!.mano.map((carta) => carta.id));
        }

        expect(manos[0]).toEqual(manos[1]);
        expect(manos[0]).not.toEqual(manos[2]);
      });

      it('tras una acción el emisor recibe la respuesta, luego los eventos y luego su vista', async () => {
        await iniciar({ semilla: () => 'orden' });
        const { jugadores } = await mesa('Ana', 'Beto');
        const [vista] = await empezar(jugadores);
        const actor = enTurno(jugadores, vista!);
        const orden: string[] = [];
        actor.cliente.on('partida:eventos', () => orden.push('eventos'));
        actor.cliente.on('partida:vista', () => orden.push('vista'));

        actor.cliente.emit(
          'partida:accion',
          { version: vista!.version, accion: { tipo: 'robar_mazo' } },
          (respuesta) => orden.push(respuesta.ok ? 'respuesta' : respuesta.error),
        );
        await vistaDesde(actor, vista!.version + 1);

        expect(orden).toEqual(['respuesta', 'eventos', 'vista']);
      });

      it('un error del motor solo le llega a quien actuó y nadie recibe vista nueva', async () => {
        await iniciar({ semilla: () => 'error' });
        const { codigo, jugadores } = await mesa('Ana', 'Beto');
        const [vista] = await empezar(jugadores);
        const actor = enTurno(jugadores, vista!);
        const fuera = siguiente(jugadores, actor);
        const recibidos: unknown[] = [];
        for (const { cliente } of jugadores) {
          cliente.on('partida:vista', (v) => recibidos.push(v));
          cliente.on('partida:eventos', (e) => recibidos.push(e));
        }

        expect(
          await fuera.cliente.emitWithAck('partida:accion', {
            version: vista!.version,
            accion: { tipo: 'robar_mazo' },
          }),
        ).toEqual({ ok: false, error: 'NO_ES_TU_TURNO' });
        expect(
          await actor.cliente.emitWithAck('partida:accion', {
            version: vista!.version,
            accion: { tipo: 'botar', cartaId: vista!.mano[0]!.id },
          }),
        ).toEqual({ ok: false, error: 'DEBES_ROBAR' });
        for (const { cliente } of jugadores) await sincronizar(cliente);

        expect(recibidos).toEqual([]);
        expect(salas.obtener(codigo)?.partida?.version).toBe(vista!.version);
      });

      it('fuera de una partida, una acción recibe SIN_PARTIDA o NO_ESTAS_EN_SALA', async () => {
        await iniciar();
        const { jugadores } = await mesa('Ana', 'Beto');
        const accion = { version: 0, accion: { tipo: 'robar_mazo' } } as const;

        expect(await jugadores[0]!.cliente.emitWithAck('partida:accion', accion)).toEqual({
          ok: false,
          error: 'SIN_PARTIDA',
        });
        const afuera = await nuevoCliente();
        expect(await afuera.emitWithAck('partida:accion', accion)).toEqual({
          ok: false,
          error: 'NO_ESTAS_EN_SALA',
        });
      });

      it('quien recarga después de robar vuelve a la mesa en la misma fase del turno', async () => {
        await iniciar({ semilla: () => 'recarga' });
        const { codigo, jugadores } = await mesa('Ana', 'Beto');
        const [vista] = await empezar(jugadores);
        const actor = enTurno(jugadores, vista!);
        const testigo = siguiente(jugadores, actor);
        await actor.cliente.emitWithAck('partida:accion', {
          version: vista!.version,
          accion: { tipo: 'robar_mazo' },
        });
        const antes = await vistaDesde(actor, vista!.version + 1);
        const desconectado = new Promise((resolve) =>
          testigo.cliente.once('jugador:desconectado', resolve),
        );
        actor.cliente.disconnect();
        await desconectado;

        const nueva = await nuevoCliente();
        const recibida = new Promise<VistaPublica>((resolve) =>
          nueva.once('partida:vista', resolve),
        );
        await nueva.emitWithAck('sala:reconectar', { codigo, token: actor.token });

        expect(await recibida).toEqual(antes);
        expect(antes).toMatchObject({ paso: 'jugar', puedeBotar: true, puedeRobarMazo: false });
      });
    });

    describe('temporizador de turno', () => {
      type Aviso = Parameters<ServerToClientEvents['partida:temporizador']>[0];
      type Eventos = Parameters<ServerToClientEvents['partida:eventos']>[0];

      /** Sala de prueba con 30 segundos de turno. */
      async function mesaConTiempo(...nombres: string[]) {
        const creada = await mesa(...nombres);
        salas.obtener(creada.codigo)!.opciones = { segundosTurno: 30, tresEscalas: true };
        return creada;
      }

      function avisos(cliente: Cliente): Aviso[] {
        const lista: Aviso[] = [];
        cliente.on('partida:temporizador', (datos) => lista.push(datos));
        return lista;
      }

      function eventosDe(cliente: Cliente): Eventos[] {
        const lista: Eventos[] = [];
        cliente.on('partida:eventos', (datos) => lista.push(datos));
        return lista;
      }

      it('sin límite, quien está conectado no tiene tiempo y nadie juega por él', async () => {
        await iniciar({ semilla: () => 'sin-limite' });
        const { codigo, jugadores } = await mesa('Ana', 'Beto');
        const recibidos = jugadores.map(({ cliente }) => avisos(cliente));
        const [vista] = await empezar(jugadores);

        reloj.avanzar(9 * 60_000);
        for (const { cliente } of jugadores) await sincronizar(cliente);

        const sinLimite = { jugadorId: vista!.turnoDe, version: vista!.version, restanteMs: null };
        expect(recibidos).toEqual([[sinLimite], [sinLimite]]);
        expect(salas.obtener(codigo)?.partida?.version).toBe(vista!.version);
      });

      it('sin límite, quien vuelve en su turno deja de tener tiempo', async () => {
        await iniciar({ semilla: () => 'sin-limite-vuelve' });
        const { codigo, jugadores } = await mesa('Ana', 'Beto');
        const [vista] = await empezar(jugadores);
        const actor = enTurno(jugadores, vista!);
        const testigo = siguiente(jugadores, actor);
        const desconectado = new Promise((resolve) =>
          testigo.cliente.once('jugador:desconectado', resolve),
        );
        actor.cliente.disconnect();
        await desconectado;
        await sincronizar(testigo.cliente);
        const delTestigo = avisos(testigo.cliente);
        reloj.avanzar(5_000);

        const nueva = await nuevoCliente();
        await nueva.emitWithAck('sala:reconectar', { codigo, token: actor.token });
        await sincronizar(nueva);
        await sincronizar(testigo.cliente);
        reloj.avanzar(9 * 60_000);

        expect(delTestigo).toEqual([
          { jugadorId: actor.jugadorId, version: vista!.version, restanteMs: null },
        ]);
        expect(salas.obtener(codigo)?.partida?.version).toBe(vista!.version);
      });

      it('sin límite, quien se desconecta en su turno tiene 20 segundos', async () => {
        await iniciar({ semilla: () => 'sin-limite-desconecta' });
        const { codigo, jugadores } = await mesa('Ana', 'Beto');
        const [vista] = await empezar(jugadores);
        const actor = enTurno(jugadores, vista!);
        const testigo = siguiente(jugadores, actor);
        const recibidos = avisos(testigo.cliente);
        const desconectado = new Promise((resolve) =>
          testigo.cliente.once('jugador:desconectado', resolve),
        );

        actor.cliente.disconnect();
        await desconectado;
        await sincronizar(testigo.cliente);

        expect(recibidos).toEqual([
          { jugadorId: actor.jugadorId, version: vista!.version, restanteMs: 20_000 },
        ]);
        reloj.avanzar(20_000);
        expect((await vistaDesde(testigo, vista!.version + 2)).turnoDe).toBe(testigo.jugadorId);
        expect(salas.obtener(codigo)?.partida).not.toBeNull();
      });

      it('al iniciar, todos saben que quien tiene el turno dispone de 30 segundos', async () => {
        await iniciar({ semilla: () => 'tiempo' });
        const { jugadores } = await mesaConTiempo('Ana', 'Beto');
        const recibidos = jugadores.map(({ cliente }) => avisos(cliente));

        const [vista] = await empezar(jugadores);
        for (const { cliente } of jugadores) await sincronizar(cliente);

        const esperado = { jugadorId: vista!.turnoDe, version: vista!.version, restanteMs: 30_000 };
        expect(recibidos).toEqual([[esperado], [esperado]]);
      });

      it('al vencer, roba del mazo y bota la carta que más vale por quien tiene el turno', async () => {
        await iniciar({ semilla: () => 'vence' });
        const { jugadores } = await mesaConTiempo('Ana', 'Beto');
        const [vista] = await empezar(jugadores);
        const actor = enTurno(jugadores, vista!);
        const testigo = siguiente(jugadores, actor);
        const eventos = eventosDe(testigo.cliente);
        const recibidos = avisos(testigo.cliente);
        const version = vista!.version;

        reloj.avanzar(29_999);
        await sincronizar(testigo.cliente);
        expect(eventos).toEqual([]);

        reloj.avanzar(1);
        const nueva = await vistaDesde(testigo, version + 2);

        expect(eventos.map((e) => [e.version, e.automatica, e.eventos.map((x) => x.tipo)])).toEqual(
          [
            [version + 1, true, ['robo_mazo']],
            [version + 2, true, ['boto', 'turno']],
          ],
        );
        const botada = eventos[1]!.eventos[0];
        expect(botada?.tipo === 'boto' && botada.carta.tipo).toBe('normal');
        expect(nueva.turnoDe).toBe(testigo.jugadorId);
        expect(nueva.pozo).toEqual(botada?.tipo === 'boto' ? botada.carta : null);
        expect((await vistaDesde(actor, version + 2)).mano).toHaveLength(12);
        await sincronizar(testigo.cliente);
        expect(recibidos.at(-1)).toEqual({
          jugadorId: testigo.jugadorId,
          version: version + 2,
          restanteMs: 30_000,
        });
      });

      it('robar no reinicia el tiempo del turno', async () => {
        await iniciar({ semilla: () => 'robar' });
        const { codigo, jugadores } = await mesaConTiempo('Ana', 'Beto');
        const [vista] = await empezar(jugadores);
        const actor = enTurno(jugadores, vista!);
        const eventos = eventosDe(actor.cliente);
        const recibidos = avisos(actor.cliente);
        const version = vista!.version;
        reloj.avanzar(20_000);

        expect(
          await actor.cliente.emitWithAck('partida:accion', {
            version,
            accion: { tipo: 'robar_mazo' },
          }),
        ).toEqual({ ok: true });
        await sincronizar(actor.cliente);
        expect(eventos.map((e) => e.automatica)).toEqual([false]);
        expect(recibidos).toEqual([
          { jugadorId: actor.jugadorId, version: version + 1, restanteMs: 10_000 },
        ]);

        reloj.avanzar(9_999);
        expect(salas.obtener(codigo)?.partida?.version).toBe(version + 1);
        reloj.avanzar(1);
        await vistaDesde(actor, version + 2);
        expect(eventos.at(-1)).toMatchObject({
          version: version + 2,
          eventos: [{ tipo: 'boto', jugadorId: actor.jugadorId }, { tipo: 'turno' }],
          automatica: true,
        });
      });

      it('quien se desconecta en su turno tiene a lo sumo 20 segundos más', async () => {
        await iniciar({ semilla: () => 'corta' });
        const { codigo, jugadores } = await mesaConTiempo('Ana', 'Beto');
        const [vista] = await empezar(jugadores);
        const actor = enTurno(jugadores, vista!);
        const testigo = siguiente(jugadores, actor);
        const recibidos = avisos(testigo.cliente);
        const version = vista!.version;
        const desconectado = new Promise((resolve) =>
          testigo.cliente.once('jugador:desconectado', resolve),
        );

        actor.cliente.disconnect();
        await desconectado;
        await sincronizar(testigo.cliente);

        expect(recibidos).toEqual([{ jugadorId: actor.jugadorId, version, restanteMs: 20_000 }]);
        reloj.avanzar(19_999);
        expect(salas.obtener(codigo)?.partida?.version).toBe(version);
        reloj.avanzar(1);
        expect((await vistaDesde(testigo, version + 2)).turnoDe).toBe(testigo.jugadorId);
      });

      it('si le quedaban menos de 20 segundos al desconectarse, conserva lo que le quedaba', async () => {
        await iniciar({ semilla: () => 'menos' });
        const { jugadores } = await mesaConTiempo('Ana', 'Beto');
        const [vista] = await empezar(jugadores);
        const actor = enTurno(jugadores, vista!);
        const testigo = siguiente(jugadores, actor);
        const recibidos = avisos(testigo.cliente);
        const desconectado = new Promise((resolve) =>
          testigo.cliente.once('jugador:desconectado', resolve),
        );
        reloj.avanzar(28_000);

        actor.cliente.disconnect();
        await desconectado;
        await sincronizar(testigo.cliente);

        expect(recibidos).toEqual([
          { jugadorId: actor.jugadorId, version: vista!.version, restanteMs: 2_000 },
        ]);
      });

      it('el turno de un jugador desconectado dura 20 segundos', async () => {
        await iniciar({ semilla: () => 'ausente' });
        const { jugadores } = await mesaConTiempo('Ana', 'Beto', 'Caro');
        const [vista] = await empezar(jugadores);
        const actor = enTurno(jugadores, vista!);
        const ausente = siguiente(jugadores, actor);
        const tercero = siguiente(jugadores, ausente);
        const recibidos = avisos(actor.cliente);
        const desconectado = new Promise((resolve) =>
          actor.cliente.once('jugador:desconectado', resolve),
        );
        ausente.cliente.disconnect();
        await desconectado;
        let version = vista!.version;

        expect(
          await actor.cliente.emitWithAck('partida:accion', {
            version,
            accion: { tipo: 'robar_mazo' },
          }),
        ).toEqual({ ok: true });
        version++;
        const robada = await vistaDesde(actor, version);
        expect(
          await actor.cliente.emitWithAck('partida:accion', {
            version,
            accion: { tipo: 'botar', cartaId: cartaNormal(robada.mano).id },
          }),
        ).toEqual({ ok: true });
        version++;
        await sincronizar(actor.cliente);

        expect(recibidos.at(-1)).toEqual({
          jugadorId: ausente.jugadorId,
          version,
          restanteMs: 20_000,
        });
        reloj.avanzar(20_000);
        expect((await vistaDesde(actor, version + 2)).turnoDe).toBe(tercero.jugadorId);
        await sincronizar(actor.cliente);
        expect(recibidos.at(-1)).toEqual({
          jugadorId: tercero.jugadorId,
          version: version + 2,
          restanteMs: 30_000,
        });
      });

      it('al reconectar en su turno conserva el tiempo que le quedaba', async () => {
        await iniciar({ semilla: () => 'vuelve' });
        const { codigo, jugadores } = await mesaConTiempo('Ana', 'Beto');
        const [vista] = await empezar(jugadores);
        const actor = enTurno(jugadores, vista!);
        const testigo = siguiente(jugadores, actor);
        const desconectado = new Promise((resolve) =>
          testigo.cliente.once('jugador:desconectado', resolve),
        );
        actor.cliente.disconnect();
        await desconectado;
        await sincronizar(testigo.cliente);
        const delTestigo = avisos(testigo.cliente);
        reloj.avanzar(1_000);
        const nueva = await nuevoCliente();
        const propios = avisos(nueva);

        await nueva.emitWithAck('sala:reconectar', { codigo, token: actor.token });
        await sincronizar(nueva);
        await sincronizar(testigo.cliente);

        const aviso = { jugadorId: actor.jugadorId, version: vista!.version, restanteMs: 19_000 };
        expect(propios).toEqual([aviso]);
        expect(delTestigo).toEqual([aviso]);
      });

      it('sin nadie conectado la partida se pausa y sigue cuando alguien vuelve', async () => {
        await iniciar({ semilla: () => 'pausa' });
        const { codigo, jugadores } = await mesaConTiempo('Ana', 'Beto');
        const [vista] = await empezar(jugadores);
        const actor = enTurno(jugadores, vista!);
        const testigo = siguiente(jugadores, actor);
        const version = vista!.version;
        const desconectado = new Promise((resolve) =>
          testigo.cliente.once('jugador:desconectado', resolve),
        );
        actor.cliente.disconnect();
        await desconectado;
        testigo.cliente.disconnect();
        await vi.waitFor(() =>
          expect(salas.obtener(codigo)?.jugadores.every((j) => !j.conectado)).toBe(true),
        );

        reloj.avanzar(9 * 60_000);
        expect(salas.obtener(codigo)?.partida?.version).toBe(version);

        const nueva = await nuevoCliente();
        const recibidos = avisos(nueva);
        await nueva.emitWithAck('sala:reconectar', { codigo, token: testigo.token });
        await sincronizar(nueva);
        expect(recibidos).toEqual([{ jugadorId: actor.jugadorId, version, restanteMs: 20_000 }]);
        reloj.avanzar(20_000);
        expect(salas.obtener(codigo)?.partida?.version).toBe(version + 2);
      });

      it('si la partida se cancela, los desconectados tienen su reserva en la sala de espera', async () => {
        await iniciar();
        const { jugadores } = await mesaConTiempo('Ana', 'Beto', 'Caro');
        await empezar(jugadores);
        const [ana, beto, caro] = jugadores;
        const desconectado = new Promise((resolve) =>
          ana!.cliente.once('jugador:desconectado', resolve),
        );
        caro!.cliente.disconnect();
        await desconectado;
        const espera = estadoDonde(ana!.cliente, (vista) => !vista.enPartida);
        expect(await beto!.cliente.emitWithAck('sala:salir')).toEqual({ ok: true });
        expect((await espera).jugadores.map((j) => [j.nombre, j.conectado])).toEqual([
          ['Ana', true],
          ['Caro', false],
        ]);
        const sinCaro = estadoDonde(ana!.cliente, (vista) => vista.jugadores.length === 1);

        reloj.avanzar(60_000);

        expect((await sinCaro).jugadores.map((j) => j.nombre)).toEqual(['Ana']);
      });

      it('al terminar la partida, los desconectados tienen su reserva en la sala de espera', async () => {
        await iniciar({ semilla: () => 'fin' });
        const { codigo, jugadores } = await mesaConTiempo('Ana', 'Beto');
        const [vista] = await empezar(jugadores);
        const actor = enTurno(jugadores, vista!);
        const ausente = siguiente(jugadores, actor);
        let accion = { tipo: 'botar', cartaId: '' } as { tipo: 'botar'; cartaId: string };
        const version = forzar(codigo, (partida) => {
          const final = aUnPasoDelFinal(partida, actor.jugadorId);
          accion = final.accion;
          return final.estado;
        });
        const desconectado = new Promise((resolve) =>
          actor.cliente.once('jugador:desconectado', resolve),
        );
        ausente.cliente.disconnect();
        await desconectado;
        const espera = estadoDonde(actor.cliente, (v) => !v.enPartida);

        expect(await actor.cliente.emitWithAck('partida:accion', { version, accion })).toEqual({
          ok: true,
        });

        expect((await espera).jugadores.find((j) => j.id === ausente.jugadorId)?.conectado).toBe(
          false,
        );
        const sinAusente = estadoDonde(actor.cliente, (v) => v.jugadores.length === 1);
        reloj.avanzar(60_000);
        expect((await sinAusente).jugadores.map((j) => j.id)).toEqual([actor.jugadorId]);
      });

      it('al cerrar una ronda corre la pausa entre rondas y al vencer se reparte la siguiente', async () => {
        await iniciar({ semilla: () => 'pausa-ronda' });
        const { codigo, jugadores } = await mesaConTiempo('Ana', 'Beto');
        const [vista] = await empezar(jugadores);
        const actor = enTurno(jugadores, vista!);
        const testigo = siguiente(jugadores, actor);
        let accion = { tipo: 'botar', cartaId: '' } as { tipo: 'botar'; cartaId: string };
        const version = forzar(codigo, (partida) => {
          const cierre = aUnPasoDeCerrarRonda(partida, actor.jugadorId);
          accion = cierre.accion;
          return cierre.estado;
        });
        const eventos = eventosDe(testigo.cliente);
        const recibidos = avisos(testigo.cliente);

        expect(await actor.cliente.emitWithAck('partida:accion', { version, accion })).toEqual({
          ok: true,
        });
        const terminada = await vistaDesde(testigo, version + 1);
        await sincronizar(testigo.cliente);

        expect(terminada.fase).toEqual({ tipo: 'ronda_terminada', ganadorId: actor.jugadorId });
        expect(terminada.resultados).toHaveLength(1);
        expect(recibidos.at(-1)).toEqual({
          jugadorId: testigo.jugadorId,
          version: version + 1,
          restanteMs: 10_000,
        });
        reloj.avanzar(9_999);
        expect(salas.obtener(codigo)?.partida?.version).toBe(version + 1);

        reloj.avanzar(1);
        const nueva = await vistaDesde(testigo, version + 2);
        expect(nueva).toMatchObject({ ronda: 2, fase: { tipo: 'jugando' }, juegos: [] });
        expect(nueva.turnoDe).toBe(testigo.jugadorId);
        expect(nueva.mano).toHaveLength(12);
        expect(eventos.at(-1)).toEqual({
          version: version + 2,
          eventos: [
            { tipo: 'nueva_ronda', ronda: 2 },
            { tipo: 'turno', jugadorId: testigo.jugadorId },
          ],
          automatica: true,
        });
      });

      it('si el turno vencido cierra la ronda, la siguiente no se reparte sin la pausa', async () => {
        await iniciar({ semilla: () => 'cierre-automatico' });
        const { codigo, jugadores } = await mesaConTiempo('Ana', 'Beto');
        const [vista] = await empezar(jugadores);
        const actor = enTurno(jugadores, vista!);
        const testigo = siguiente(jugadores, actor);
        const version = forzar(codigo, (partida) => ({
          ...partida,
          mazo: partida.mazo.slice(-1),
          rebarajadas: 2,
        }));
        const eventos = eventosDe(testigo.cliente);

        reloj.avanzar(30_000);
        const cerrada = await vistaDesde(testigo, version + 2);
        await sincronizar(testigo.cliente);

        expect(cerrada.fase).toEqual({ tipo: 'ronda_terminada', ganadorId: null });
        expect(eventos.map((e) => e.eventos.map((x) => x.tipo))).toEqual([
          ['robo_mazo'],
          ['boto', 'fin_ronda'],
        ]);
        reloj.avanzar(10_000);
        expect((await vistaDesde(testigo, version + 3)).ronda).toBe(2);
      });

      it('un jugador puede pedir la ronda siguiente sin esperar la pausa', async () => {
        await iniciar({ semilla: () => 'sin-pausa' });
        const { codigo, jugadores } = await mesaConTiempo('Ana', 'Beto');
        const [vista] = await empezar(jugadores);
        const actor = enTurno(jugadores, vista!);
        const testigo = siguiente(jugadores, actor);
        let accion = { tipo: 'botar', cartaId: '' } as { tipo: 'botar'; cartaId: string };
        const version = forzar(codigo, (partida) => {
          const cierre = aUnPasoDeCerrarRonda(partida, actor.jugadorId);
          accion = cierre.accion;
          return cierre.estado;
        });
        await actor.cliente.emitWithAck('partida:accion', { version, accion });

        expect(
          await testigo.cliente.emitWithAck('partida:accion', {
            version: version + 1,
            accion: { tipo: 'siguiente_ronda' },
          }),
        ).toEqual({ ok: true });
        expect((await vistaDesde(actor, version + 2)).ronda).toBe(2);
      });

      it('al iniciar con un asiento desconectado, la reserva deja de correr', async () => {
        await iniciar();
        const { codigo, jugadores } = await mesaConTiempo('Ana', 'Beto');
        const [ana, beto] = jugadores;
        const desconectado = new Promise((resolve) =>
          ana!.cliente.once('jugador:desconectado', resolve),
        );
        beto!.cliente.disconnect();
        await desconectado;

        expect(await ana!.cliente.emitWithAck('partida:iniciar')).toEqual({ ok: true });
        reloj.avanzar(60_000);
        await sincronizar(ana!.cliente);

        expect(salas.obtener(codigo)?.jugadores).toHaveLength(2);
        expect(salas.obtener(codigo)?.partida).not.toBeNull();
      });

      it('la conexión reemplazada deja de recibir la partida', async () => {
        await iniciar({ semilla: () => 'reemplazo' });
        const { codigo, jugadores } = await mesaConTiempo('Ana', 'Beto');
        const [vista] = await empezar(jugadores);
        const actor = enTurno(jugadores, vista!);
        const reemplazada = new Promise<void>((resolve) =>
          actor.cliente.once('sesion:reemplazada', () => resolve()),
        );
        const nueva = seguir(await nuevoCliente(), actor.jugadorId, actor.token);
        await nueva.cliente.emitWithAck('sala:reconectar', { codigo, token: actor.token });
        await reemplazada;
        const recibidos: unknown[] = [];
        actor.cliente.on('partida:vista', (datos) => recibidos.push(datos));
        actor.cliente.on('partida:eventos', (datos) => recibidos.push(datos));
        actor.cliente.on('partida:temporizador', (datos) => recibidos.push(datos));
        const version = (await vistaDesde(nueva, vista!.version)).version;

        expect(
          await nueva.cliente.emitWithAck('partida:accion', {
            version,
            accion: { tipo: 'robar_mazo' },
          }),
        ).toEqual({ ok: true });
        await vistaDesde(nueva, version + 1);
        await sincronizar(actor.cliente);

        expect(recibidos).toEqual([]);
      });

      it('las acciones automáticas no cuentan como actividad', async () => {
        await iniciar();
        const { codigo, jugadores } = await mesaConTiempo('Ana', 'Beto');
        await empezar(jugadores);
        const cerradas = jugadores.map(({ cliente }) => {
          const cerrada = vi.fn();
          cliente.on('sala:cerrada', cerrada);
          return cerrada;
        });

        reloj.avanzar(15_000);
        expect(await jugadores[0]!.cliente.emitWithAck('partida:iniciar')).toEqual({
          ok: false,
          error: 'PARTIDA_EN_CURSO',
        });
        reloj.avanzar(10 * 60_000 - 1);
        await sincronizar(jugadores[0]!.cliente);
        expect(salas.obtener(codigo)).toBeDefined();

        reloj.avanzar(1);
        for (const { cliente } of jugadores) await sincronizar(cliente);

        expect(salas.obtener(codigo)).toBeUndefined();
        expect(reloj.pendientes()).toBe(0);
        for (const cerrada of cerradas) expect(cerrada).toHaveBeenCalledOnce();
      });

      it('el tiempo de turno es el que eligió el anfitrión para la sala', async () => {
        await iniciar({ semilla: () => 'corto' });
        const { jugadores } = await mesa('Ana', 'Beto');
        expect(
          await jugadores[0]!.cliente.emitWithAck('sala:opciones', {
            segundosTurno: 15,
            tresEscalas: true,
          }),
        ).toEqual({ ok: true });
        const recibidos = avisos(jugadores[1]!.cliente);
        const [vista] = await empezar(jugadores);
        const actor = enTurno(jugadores, vista!);
        const testigo = siguiente(jugadores, actor);
        const eventos = eventosDe(testigo.cliente);

        expect(recibidos).toEqual([
          { jugadorId: actor.jugadorId, version: vista!.version, restanteMs: 15_000 },
        ]);
        reloj.avanzar(14_999);
        await sincronizar(testigo.cliente);
        expect(eventos).toEqual([]);

        reloj.avanzar(1);
        await vistaDesde(testigo, vista!.version + 2);
        expect(eventos.map((e) => e.automatica)).toEqual([true, true]);
      });
    });

    describe('chat, opciones, expulsión y revancha', () => {
      it('un mensaje llega a toda la sala con el nombre del autor y quien entra después recibe el historial', async () => {
        await iniciar();
        const { codigo, jugadores } = await mesa('Ana', 'Beto');
        const [ana, beto] = jugadores;
        const recibido = new Promise((resolve) => beto!.cliente.once('chat:mensaje', resolve));

        expect(await ana!.cliente.emitWithAck('chat:enviar', { texto: '  hola  ' })).toEqual({
          ok: true,
        });

        const mensaje = { id: 1, jugadorId: ana!.jugadorId, nombre: 'Ana', texto: 'hola' };
        expect(await recibido).toEqual(mensaje);
        const caro = await nuevoCliente();
        const historial = new Promise((resolve) => caro.once('chat:historial', resolve));
        await caro.emitWithAck('sala:unirse', { codigo, nombre: 'Caro' });
        expect(await historial).toEqual([mensaje]);
      });

      it('rechaza mensajes vacíos, de más de 200 caracteres o demasiado seguidos', async () => {
        await iniciar();
        const { jugadores } = await mesa('Ana', 'Beto');
        const ana = jugadores[0]!.cliente;
        const recibidos: unknown[] = [];
        jugadores[1]!.cliente.on('chat:mensaje', (mensaje) => recibidos.push(mensaje));

        for (const texto of ['   ', 'x'.repeat(201)]) {
          expect(await ana.emitWithAck('chat:enviar', { texto })).toEqual({
            ok: false,
            error: 'PAYLOAD_INVALIDO',
          });
        }
        for (const texto of ['x'.repeat(200), 'b', 'c']) {
          expect(await ana.emitWithAck('chat:enviar', { texto })).toEqual({ ok: true });
        }
        expect(await ana.emitWithAck('chat:enviar', { texto: 'd' })).toEqual({
          ok: false,
          error: 'CHAT_MUY_SEGUIDO',
        });
        reloj.avanzar(5_000);
        expect(await ana.emitWithAck('chat:enviar', { texto: 'e' })).toEqual({ ok: true });
        await sincronizar(jugadores[1]!.cliente);
        expect(recibidos).toHaveLength(4);

        const afuera = await nuevoCliente();
        expect(await afuera.emitWithAck('chat:enviar', { texto: 'hola' })).toEqual({
          ok: false,
          error: 'NO_ESTAS_EN_SALA',
        });
      });

      it('se puede chatear durante la partida y al volver a la sala se recibe el historial', async () => {
        await iniciar();
        const { codigo, jugadores } = await mesa('Ana', 'Beto');
        await empezar(jugadores);
        const beto = jugadores[1]!;

        expect(await beto.cliente.emitWithAck('chat:enviar', { texto: 'suerte' })).toEqual({
          ok: true,
        });
        beto.cliente.disconnect();
        const otra = await nuevoCliente();
        const historial = new Promise((resolve) => otra.once('chat:historial', resolve));
        await otra.emitWithAck('sala:reconectar', { codigo, token: beto.token });

        expect(await historial).toEqual([
          { id: 1, jugadorId: beto.jugadorId, nombre: 'Beto', texto: 'suerte' },
        ]);
      });

      it('solo el anfitrión cambia las opciones y todos ven el cambio', async () => {
        await iniciar();
        const { jugadores } = await mesa('Ana', 'Beto');
        const [ana, beto] = jugadores;
        const opciones = { segundosTurno: 60, tresEscalas: true } as const;

        expect(await beto!.cliente.emitWithAck('sala:opciones', opciones)).toEqual({
          ok: false,
          error: 'SOLO_ANFITRION',
        });
        expect(
          await ana!.cliente.emitWithAck('sala:opciones', {
            ...opciones,
            segundosTurno: 45,
          } as never),
        ).toEqual({ ok: false, error: 'PAYLOAD_INVALIDO' });
        const visto = estadoDonde(beto!.cliente, (vista) => vista.opciones.segundosTurno === 60);
        expect(await ana!.cliente.emitWithAck('sala:opciones', opciones)).toEqual({ ok: true });
        expect((await visto).opciones).toEqual(opciones);

        await empezar(jugadores);
        expect(await ana!.cliente.emitWithAck('sala:opciones', opciones)).toEqual({
          ok: false,
          error: 'PARTIDA_EN_CURSO',
        });
      });

      it('el expulsado recibe el aviso, deja de recibir la sala y puede volver a entrar', async () => {
        await iniciar();
        const { codigo, jugadores } = await mesa('Ana', 'Beto', 'Caro');
        const [ana, beto, caro] = jugadores;
        const expulsado = vi.fn();
        beto!.cliente.on('sala:expulsado', expulsado);

        expect(
          await caro!.cliente.emitWithAck('sala:expulsar', { jugadorId: beto!.jugadorId }),
        ).toEqual({ ok: false, error: 'SOLO_ANFITRION' });
        const sinBeto = estadoDonde(caro!.cliente, (vista) => vista.jugadores.length === 2);
        expect(
          await ana!.cliente.emitWithAck('sala:expulsar', { jugadorId: beto!.jugadorId }),
        ).toEqual({ ok: true });

        expect((await sinBeto).jugadores.map((j) => j.nombre)).toEqual(['Ana', 'Caro']);
        await sincronizar(beto!.cliente);
        expect(expulsado).toHaveBeenCalledOnce();
        const recibidos = vi.fn();
        beto!.cliente.on('sala:estado', recibidos);
        beto!.cliente.on('chat:mensaje', recibidos);
        await ana!.cliente.emitWithAck('chat:enviar', { texto: 'hola' });
        await caro!.cliente.emitWithAck('sala:salir');
        await sincronizar(beto!.cliente);
        expect(recibidos).not.toHaveBeenCalled();
        expect(await beto!.cliente.emitWithAck('chat:enviar', { texto: 'hola' })).toEqual({
          ok: false,
          error: 'NO_ESTAS_EN_SALA',
        });
        expect(await beto!.cliente.emitWithAck('sala:unirse', { codigo, nombre: 'Beto' })).toEqual(
          expect.objectContaining({ ok: true }),
        );
      });

      it('expulsar a un desconectado libera su asiento sin esperar la reserva', async () => {
        await iniciar();
        const { codigo, jugadores } = await mesa('Ana', 'Beto');
        const [ana, beto] = jugadores;
        const desconectado = estadoDonde(ana!.cliente, (vista) => !vista.jugadores[1]?.conectado);
        beto!.cliente.disconnect();
        await desconectado;

        expect(
          await ana!.cliente.emitWithAck('sala:expulsar', { jugadorId: beto!.jugadorId }),
        ).toEqual({ ok: true });
        const estados = vi.fn();
        ana!.cliente.on('sala:estado', estados);
        reloj.avanzar(60_000);
        await sincronizar(ana!.cliente);

        expect(estados).not.toHaveBeenCalled();
        expect(salas.obtener(codigo)?.jugadores.map((j) => j.nombre)).toEqual(['Ana']);
      });

      it('cuando todos aceptan la revancha empieza otra partida por quien sigue al ganador', async () => {
        await iniciar();
        const { codigo, jugadores } = await mesa('Ana', 'Beto', 'Caro');
        await jugadores[0]!.cliente.emitWithAck('sala:opciones', {
          segundosTurno: 15,
          tresEscalas: true,
        });
        const [vista] = await empezar(jugadores);
        expect(await jugadores[0]!.cliente.emitWithAck('sala:revancha')).toEqual({
          ok: false,
          error: 'PARTIDA_EN_CURSO',
        });
        const ganador = enTurno(jugadores, vista!);
        let accion = { tipo: 'botar', cartaId: '' } as { tipo: 'botar'; cartaId: string };
        const version = forzar(codigo, (partida) => {
          const final = aUnPasoDelFinal(partida, ganador.jugadorId);
          accion = final.accion;
          return final.estado;
        });
        const enEspera = jugadores.map(({ cliente }) =>
          estadoDonde(cliente, (estado) => !estado.enPartida),
        );
        const final = new Promise<VistaPublica>((resolve) =>
          jugadores[1]!.cliente.on('partida:vista', (v) => {
            if (v.fase.tipo === 'terminada') resolve(v);
          }),
        );
        expect(await ganador.cliente.emitWithAck('partida:accion', { version, accion })).toEqual({
          ok: true,
        });
        await Promise.all(enEspera);
        expect((await final).fase).toEqual({ tipo: 'terminada', ganadorId: ganador.jugadorId });
        const siguienteAlGanador = siguiente(jugadores, ganador);
        const [primero, ...resto] = jugadores;

        const votado = estadoDonde(resto[0]!.cliente, (v) => v.revancha?.length === 1);
        expect(await primero!.cliente.emitWithAck('sala:revancha')).toEqual({ ok: true });
        expect((await votado).revancha).toEqual([primero!.jugadorId]);
        await resto[0]!.cliente.emitWithAck('sala:revancha');
        expect(salas.obtener(codigo)?.partida).toBeNull();
        const nuevas = jugadores.map((jugador) => {
          jugador.vista = undefined;
          return vistaDesde(jugador, 0);
        });
        expect(await resto[1]!.cliente.emitWithAck('sala:revancha')).toEqual({ ok: true });

        const recibidos: unknown[] = [];
        jugadores[0]!.cliente.on('partida:temporizador', (datos) => recibidos.push(datos));
        const [nueva] = await Promise.all(nuevas);
        expect(nueva).toMatchObject({ version: 0, ronda: 1 });
        expect(nueva!.turnoDe).toBe(siguienteAlGanador.jugadorId);
        expect(nueva!.jugadores[0]?.id).toBe(siguienteAlGanador.jugadorId);
        expect(nueva!.jugadores.every((j) => j.puntos === 0)).toBe(true);
        await sincronizar(jugadores[0]!.cliente);
        expect(recibidos.at(-1)).toEqual({
          jugadorId: siguienteAlGanador.jugadorId,
          version: 0,
          restanteMs: 15_000,
        });
      });

      it('en partida no se puede expulsar', async () => {
        await iniciar();
        const { jugadores } = await mesa('Ana', 'Beto');
        await empezar(jugadores);

        expect(
          await jugadores[0]!.cliente.emitWithAck('sala:expulsar', {
            jugadorId: jugadores[1]!.jugadorId,
          }),
        ).toEqual({ ok: false, error: 'PARTIDA_EN_CURSO' });
      });
    });

    it('un error inesperado responde ERROR_INTERNO y el servidor sigue operando', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      await iniciar({
        semilla: () => {
          throw new Error('falla de prueba');
        },
      });
      const { jugadores } = await mesa('Ana', 'Beto');

      expect(await jugadores[0]!.cliente.emitWithAck('partida:iniciar')).toEqual({
        ok: false,
        error: 'ERROR_INTERNO',
      });
      expect(console.error).toHaveBeenCalledOnce();
      expect(await jugadores[1]!.cliente.emitWithAck('sala:salir')).toEqual({ ok: true });
    });
  });
});
