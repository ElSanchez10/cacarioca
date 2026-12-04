import type { ClientToServerEvents, ServerToClientEvents } from '@cacarioca/shared';
import type { SocketSala } from './sala.svelte.js';

type EventoCliente = keyof ClientToServerEvents;
type EventoServidor = keyof ServerToClientEvents | 'connect' | 'disconnect' | 'connect_error';
type Oyente = (...args: unknown[]) => void;

export interface Emision {
  evento: EventoCliente;
  datos: unknown;
}

/** Socket en memoria para pruebas: guarda lo que se emite y deja simular al servidor. */
export function crearSocketFalso() {
  const oyentes = new Map<string, Oyente[]>();
  const emisiones: Emision[] = [];
  let responder: (evento: EventoCliente, datos: unknown) => unknown = () => ({ ok: true });

  const socket = {
    on(evento: string, oyente: Oyente) {
      oyentes.set(evento, [...(oyentes.get(evento) ?? []), oyente]);
      return socket;
    },
    timeout() {
      return {
        emitWithAck: (evento: EventoCliente, ...args: unknown[]) => {
          emisiones.push({ evento, datos: args[0] });
          return new Promise((resolve, reject) => {
            const respuesta = responder(evento, args[0]);
            if (respuesta instanceof Error) reject(respuesta);
            else resolve(respuesta);
          });
        },
      };
    },
  };

  return {
    socket: socket as unknown as SocketSala,
    emisiones,
    /** Define la respuesta a cada emisión; devolver un `Error` simula que el servidor no respondió. */
    responderCon(funcion: (evento: EventoCliente, datos: unknown) => unknown) {
      responder = funcion;
    },
    recibir(evento: EventoServidor, ...args: unknown[]) {
      for (const oyente of oyentes.get(evento) ?? []) oyente(...args);
    },
  };
}
