import type {
  ClientToServerEvents,
  MensajeChat,
  ServerToClientEvents,
  VistaPublica,
  VistaSala,
} from '@cacarioca/shared';
import { io, type Socket } from 'socket.io-client';
import { afterEach, describe, expect, inject, it } from 'vitest';

type Cliente = Socket<ServerToClientEvents, ClientToServerEvents>;

const clientes: Cliente[] = [];

afterEach(() => {
  for (const cliente of clientes.splice(0)) cliente.disconnect();
});

async function conectar(): Promise<Cliente> {
  const cliente: Cliente = io(inject('url'), {
    transports: ['websocket'],
    forceNew: true,
    reconnection: false,
  });
  clientes.push(cliente);
  await new Promise<void>((resolve, reject) => {
    cliente.once('connect', () => resolve());
    cliente.once('connect_error', reject);
  });
  return cliente;
}

/** Espera el primer valor del evento que cumpla la condición. */
function esperar<T>(
  cliente: Cliente,
  evento: 'sala:estado' | 'partida:vista' | 'chat:mensaje',
  cumple: (valor: T) => boolean = () => true,
): Promise<T> {
  return new Promise((resolve) => {
    const revisar = (valor: T) => {
      if (!cumple(valor)) return;
      cliente.off(evento, revisar as never);
      resolve(valor);
    };
    cliente.on(evento, revisar as never);
  });
}

describe('sala con amigos por red', () => {
  it('se arma la sala, se eligen las opciones, se chatea, empieza la partida y se cancela si alguien sale', async () => {
    const ana = await conectar();
    const creada = await ana.emitWithAck('sala:crear', { nombre: 'Ana' });
    if (!creada.ok) throw new Error(creada.error);
    const { codigo } = creada;

    const beto = await conectar();
    const caro = await conectar();
    const conTres = esperar<VistaSala>(ana, 'sala:estado', (v) => v.jugadores.length === 3);
    expect(await beto.emitWithAck('sala:unirse', { codigo, nombre: 'Beto' })).toMatchObject({
      ok: true,
    });
    expect(await caro.emitWithAck('sala:unirse', { codigo, nombre: 'Caro' })).toMatchObject({
      ok: true,
    });
    expect((await conTres).jugadores.map((j) => j.nombre)).toEqual(['Ana', 'Beto', 'Caro']);

    const opciones = esperar<VistaSala>(
      beto,
      'sala:estado',
      (v) => v.opciones.segundosTurno === 60,
    );
    expect(
      await ana.emitWithAck('sala:opciones', { segundosTurno: 60, tresEscalas: true }),
    ).toEqual({ ok: true });
    expect((await opciones).opciones).toEqual({ segundosTurno: 60, tresEscalas: true });

    const mensaje = esperar<MensajeChat>(caro, 'chat:mensaje');
    expect(await beto.emitWithAck('chat:enviar', { texto: '¡a jugar!' })).toEqual({ ok: true });
    expect(await mensaje).toMatchObject({ nombre: 'Beto', texto: '¡a jugar!' });

    const vistas = [ana, beto, caro].map((c) => esperar<VistaPublica>(c, 'partida:vista'));
    expect(await ana.emitWithAck('partida:iniciar')).toEqual({ ok: true });
    const recibidas = await Promise.all(vistas);
    for (const vista of recibidas) {
      expect(vista.jugadores.map((j) => j.nombre)).toEqual(['Beto', 'Caro', 'Ana']);
      expect(vista.turnoDe).toBe(vista.jugadores[0]?.id);
      expect(vista).toMatchObject({ ronda: 1, contrato: { trios: 2, escalas: 0 }, cartasMazo: 71 });
      expect(vista.mano).toHaveLength(12);
      expect(vista.jugadores.map((j) => j.cartas)).toEqual([12, 12, 12]);
    }
    const ids = recibidas.flatMap((v) => v.mano.map((c) => c.id));
    expect(new Set(ids).size).toBe(36);

    const cancelada = new Promise((resolve) => ana.once('partida:cancelada', resolve));
    const espera = esperar<VistaSala>(ana, 'sala:estado', (v) => !v.enPartida);
    expect(await caro.emitWithAck('sala:salir')).toEqual({ ok: true });
    await cancelada;
    expect((await espera).jugadores.map((j) => j.nombre)).toEqual(['Ana', 'Beto']);
  });
});
