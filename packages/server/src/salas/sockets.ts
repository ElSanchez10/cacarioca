import { accionAutomatica, vistaPara, type Estado, type Evento } from '@cacarioca/engine';
import {
  ESQUEMAS_EVENTOS,
  type ClientToServerEvents,
  type ServerToClientEvents,
} from '@cacarioca/shared';
import type { Server, Socket } from 'socket.io';
import { crearAlarmas, type Reloj } from '../reloj.js';
import { vistaSala, type RegistroSalas, type Sala } from './registro.js';

/** Duraciones en milisegundos. */
export interface Tiempos {
  /** Antes de dar por desconectado a quien perdió la conexión; 0 lo da por desconectado al tiro. */
  gracia: number;
  /** Para actuar en el turno si quien debe hacerlo está desconectado. */
  esperaCorta: number;
  /** Reserva del asiento de un desconectado en la sala de espera. */
  reserva: number;
  /** Sin mensajes de los jugadores antes de eliminar la sala. */
  inactividad: number;
  /** Pausa entre rondas, con el marcador a la vista, antes de repartir la siguiente. */
  pausaRonda: number;
}

export const TIEMPOS_POR_DEFECTO: Tiempos = {
  gracia: 8_000,
  esperaCorta: 20_000,
  reserva: 60_000,
  inactividad: 10 * 60_000,
  pausaRonda: 10_000,
};

/** Tras estos eventos el tiempo corre para otro: el siguiente turno o la pausa entre rondas. */
function cambiaQuienActua(evento: Evento): boolean {
  return evento.tipo === 'turno' || evento.tipo === 'fin_ronda';
}

export interface OpcionesSalas {
  /** Semilla de cada partida nueva. */
  semilla: () => string;
  reloj: Reloj;
  tiempos: Tiempos;
}

export interface DatosSocket {
  codigo?: string;
  jugadorId?: string;
}

export type ServidorJuego = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  DatosSocket
>;
/** Un esquema por cada evento del cliente; falta uno y no compila. */
const ESQUEMAS: { [E in keyof ClientToServerEvents]: (typeof ESQUEMAS_EVENTOS)[E] } =
  ESQUEMAS_EVENTOS;

type SocketJuego = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  DatosSocket
>;

/**
 * Valida los argumentos de cada evento con su esquema y los reemplaza por los normalizados.
 * Sin función de respuesta el evento se descarta; con argumentos inválidos o un evento
 * desconocido se responde `PAYLOAD_INVALIDO`. Llama a `aceptado` con cada evento válido.
 */
function validarEventos(socket: SocketJuego, aceptado: () => void): void {
  socket.use((paquete, next) => {
    const [evento, ...argumentos] = paquete;
    const responder = argumentos.at(-1);
    if (typeof responder !== 'function') return;
    const esquema = Object.hasOwn(ESQUEMAS, evento)
      ? ESQUEMAS[evento as keyof typeof ESQUEMAS]
      : undefined;
    const datos = esquema?.safeParse(argumentos.slice(0, -1));
    if (!datos?.success) {
      responder({ ok: false, error: 'PAYLOAD_INVALIDO' });
      return;
    }
    paquete.splice(1, argumentos.length - 1, ...datos.data);
    aceptado();
    next();
  });
}

/**
 * Envuelve un handler para que un error inesperado no detenga el servidor: se registra y, si el
 * evento tiene función de respuesta, se responde `ERROR_INTERNO`.
 */
function protegido<A extends unknown[]>(manejar: (...argumentos: A) => void) {
  return (...argumentos: A): void => {
    try {
      manejar(...argumentos);
    } catch (error) {
      console.error(error);
      const responder = argumentos.at(-1);
      if (typeof responder === 'function') responder({ ok: false, error: 'ERROR_INTERNO' });
    }
  };
}

export function registrarSalas(
  io: ServidorJuego,
  registro: RegistroSalas,
  { semilla, reloj, tiempos }: OpcionesSalas,
): void {
  const alarmas = crearAlarmas(reloj);
  /** Conexión actual de cada jugador conectado. */
  const conexiones = new Map<string, SocketJuego>();

  function difundir(sala: Sala): void {
    io.to(sala.codigo).emit('sala:estado', vistaSala(sala));
  }

  /** Cada jugador está en una room con su id, por la que recibe su vista. */
  function enviarVista(estado: Estado, jugadorId: string): void {
    const vista = vistaPara(estado, jugadorId);
    if (vista.ok) io.to(jugadorId).emit('partida:vista', vista.valor);
  }

  function enviarVistas(sala: Sala, estado: Estado): void {
    for (const { id } of sala.jugadores) enviarVista(estado, id);
  }

  /** Avisa a `destino` cuánto le queda a quien debe actuar; nada si la partida está en pausa. */
  function avisarTemporizador(sala: Sala, destino: string = sala.codigo): void {
    const restanteMs = alarmas.restante(`${sala.codigo}:turno`);
    if (!sala.partida || restanteMs === undefined) return;
    const automatica = accionAutomatica(sala.partida);
    if (!automatica) return;
    io.to(destino).emit('partida:temporizador', {
      jugadorId: automatica.jugadorId,
      version: sala.partida.version,
      restanteMs,
    });
  }

  /**
   * Arma el tiempo de quien debe actuar, sin pasar de `maximo`: el de la sala si está conectado
   * y la espera corta si no; entre rondas, la pausa. Con turno sin límite, quien está conectado
   * no tiene tiempo. Sin nadie conectado, la partida queda en pausa.
   */
  function armarTurno(sala: Sala, maximo = Infinity): void {
    const nombre = `${sala.codigo}:turno`;
    const partida = sala.partida;
    const automatica = partida && accionAutomatica(partida);
    if (!partida || !automatica || !sala.jugadores.some((j) => j.conectado)) {
      return alarmas.cancelar(nombre);
    }
    const conectado = sala.jugadores.find((j) => j.id === automatica.jugadorId)?.conectado;
    const turno = sala.opciones.segundosTurno * 1_000;
    const entreRondas = partida.fase.tipo === 'ronda_terminada';
    if (!entreRondas && conectado && turno === 0) {
      alarmas.cancelar(nombre);
      io.to(sala.codigo).emit('partida:temporizador', {
        jugadorId: automatica.jugadorId,
        version: partida.version,
        restanteMs: null,
      });
      return;
    }
    const espera = Math.min(
      entreRondas ? tiempos.pausaRonda : conectado ? turno : tiempos.esperaCorta,
      maximo,
    );
    alarmas.armar(
      nombre,
      espera,
      protegido(() => vencerTurno(sala.codigo)),
    );
    avisarTemporizador(sala);
  }

  /** Aplica las acciones automáticas de quien debe actuar hasta que cambie el turno o termine la ronda. */
  function vencerTurno(codigo: string): void {
    for (let paso = 0; paso < 3; paso++) {
      const partida = registro.obtener(codigo)?.partida;
      if (!partida) return;
      const automatica = accionAutomatica(partida);
      if (!automatica) return;
      const { jugadorId, accion } = automatica;
      const resultado = registro.aplicarAccion(codigo, jugadorId, partida.version, accion);
      if (!resultado.ok) throw new Error(`Acción automática rechazada: ${resultado.error}`);
      publicar(resultado.sala, resultado.estado, resultado.eventos, true);
      if (resultado.eventos.some(cambiaQuienActua)) return;
    }
    throw new Error('La acción automática no termina el turno');
  }

  /**
   * Difunde el resultado de una acción: eventos, vistas y el temporizador, que se rearma si
   * cambió el turno o terminó la ronda. Si terminó la partida, la sala vuelve a la espera.
   */
  function publicar(
    sala: Sala,
    estado: Estado,
    eventos: readonly Evento[],
    automatica: boolean,
  ): void {
    io.to(sala.codigo).emit('partida:eventos', { version: estado.version, eventos, automatica });
    enviarVistas(sala, estado);
    if (!sala.partida) return volverAEspera(sala);
    if (eventos.some(cambiaQuienActua)) armarTurno(sala);
    else avisarTemporizador(sala);
  }

  /** Avisa a todos que empezó la partida y arma el primer turno. */
  function comenzar(sala: Sala, estado: Estado): void {
    alarmas.cancelarPrefijo(`${sala.codigo}:reserva:`);
    difundir(sala);
    enviarVistas(sala, estado);
    armarTurno(sala);
  }

  /** Sin temporizador de turno; los desconectados tienen su reserva. */
  function volverAEspera(sala: Sala): void {
    alarmas.cancelar(`${sala.codigo}:turno`);
    for (const jugador of sala.jugadores) {
      if (!jugador.conectado) reservar(sala.codigo, jugador.id);
    }
    difundir(sala);
  }

  /** Si el jugador no vuelve a tiempo, sale de la sala. */
  function reservar(codigo: string, jugadorId: string): void {
    alarmas.armar(
      `${codigo}:reserva:${jugadorId}`,
      tiempos.reserva,
      protegido(() => quitar(codigo, jugadorId)),
    );
  }

  /** Reinicia la cuenta de inactividad de la sala. */
  function registrarActividad(codigo: string): void {
    alarmas.armar(
      `${codigo}:inactividad`,
      tiempos.inactividad,
      protegido(() => cerrar(codigo)),
    );
  }

  /** Elimina la sala y saca de ella a los conectados. */
  function cerrar(codigo: string): void {
    const sala = registro.obtener(codigo);
    if (!sala) return;
    for (const { id } of sala.jugadores) {
      const socket = conexiones.get(id);
      if (!socket) continue;
      soltar(socket);
      socket.emit('sala:cerrada');
    }
    alarmas.cancelarPrefijo(`${codigo}:`);
    registro.eliminar(codigo);
  }

  /** Quita al jugador de la sala; si había partida la cancela. */
  function quitar(codigo: string, jugadorId: string): void {
    alarmas.cancelar(`${codigo}:reserva:${jugadorId}`);
    alarmas.cancelar(`${codigo}:gracia:${jugadorId}`);
    const enPartida = registro.obtener(codigo)?.partida != null;
    const sala = registro.salir(codigo, jugadorId);
    if (!sala) return alarmas.cancelarPrefijo(`${codigo}:`);
    if (!enPartida) return difundir(sala);
    io.to(sala.codigo).emit('partida:cancelada', { jugadorId });
    volverAEspera(sala);
  }

  /** Saca la conexión de la sala sin tocar el asiento. */
  function soltar(socket: SocketJuego): void {
    const { codigo, jugadorId } = socket.data;
    if (codigo !== undefined) void socket.leave(codigo);
    if (jugadorId !== undefined) {
      void socket.leave(jugadorId);
      if (conexiones.get(jugadorId) === socket) conexiones.delete(jugadorId);
    }
    socket.data = {};
  }

  function salir(socket: SocketJuego): boolean {
    const { codigo, jugadorId } = socket.data;
    if (codigo === undefined || jugadorId === undefined) return false;
    soltar(socket);
    quitar(codigo, jugadorId);
    return true;
  }

  /**
   * El asiento queda reservado: en partida se sigue jugando y quien debe actuar tiene a lo sumo
   * la espera corta; en la sala de espera, hasta que venza la reserva.
   */
  function desconectar(codigo: string, jugadorId: string): void {
    const sala = registro.desconectar(codigo, jugadorId);
    if (!sala) return;
    io.to(codigo).emit('jugador:desconectado', { jugadorId });
    difundir(sala);
    if (!sala.partida) return reservar(codigo, jugadorId);
    const enTurno = accionAutomatica(sala.partida)?.jugadorId === jugadorId;
    if (enTurno || !sala.jugadores.some((j) => j.conectado)) {
      armarTurno(sala, alarmas.restante(`${codigo}:turno`));
    }
  }

  /**
   * Quien pierde la conexión sigue como conectado durante la gracia, para que volver de otra app
   * o de un corte breve no se note en la mesa.
   */
  function perderConexion(socket: SocketJuego): void {
    const { codigo, jugadorId } = socket.data;
    if (codigo === undefined || jugadorId === undefined) return;
    soltar(socket);
    if (tiempos.gracia === 0) return desconectar(codigo, jugadorId);
    alarmas.armar(
      `${codigo}:gracia:${jugadorId}`,
      tiempos.gracia,
      protegido(() => desconectar(codigo, jugadorId)),
    );
  }

  function entrar(socket: SocketJuego, sala: Sala, jugadorId: string): void {
    void socket.join([sala.codigo, jugadorId]);
    socket.data = { codigo: sala.codigo, jugadorId };
    conexiones.set(jugadorId, socket);
    registrarActividad(sala.codigo);
  }

  /** El asiento ya no es del jugador: si estaba conectado, se lo avisa y sale de las rooms. */
  function expulsado(codigo: string, jugadorId: string): void {
    alarmas.cancelar(`${codigo}:reserva:${jugadorId}`);
    alarmas.cancelar(`${codigo}:gracia:${jugadorId}`);
    const socket = conexiones.get(jugadorId);
    if (!socket) return;
    soltar(socket);
    socket.emit('sala:expulsado');
  }

  io.on('connection', (socket) => {
    validarEventos(socket, () => {
      if (socket.data.codigo !== undefined) registrarActividad(socket.data.codigo);
    });

    socket.on(
      'sala:crear',
      protegido(({ nombre }, responder) => {
        if (socket.data.codigo !== undefined) return responder({ ok: false, error: 'YA_EN_SALA' });
        const { sala, jugador } = registro.crear(nombre);
        entrar(socket, sala, jugador.id);
        responder({ ok: true, codigo: sala.codigo, token: jugador.token, jugadorId: jugador.id });
        difundir(sala);
        socket.emit('chat:historial', sala.chat);
      }),
    );

    socket.on(
      'sala:unirse',
      protegido(({ codigo, nombre }, responder) => {
        if (socket.data.codigo !== undefined) return responder({ ok: false, error: 'YA_EN_SALA' });
        const resultado = registro.unirse(codigo, nombre);
        if (!resultado.ok) return responder(resultado);
        const { sala, jugador } = resultado;
        entrar(socket, sala, jugador.id);
        responder({ ok: true, codigo: sala.codigo, token: jugador.token, jugadorId: jugador.id });
        difundir(sala);
        socket.emit('chat:historial', sala.chat);
      }),
    );

    socket.on(
      'sala:reconectar',
      protegido(({ codigo, token }, responder) => {
        if (socket.data.codigo !== undefined) return responder({ ok: false, error: 'YA_EN_SALA' });
        const resultado = registro.reconectar(codigo, token);
        if (!resultado.ok) return responder(resultado);
        const { sala, jugador } = resultado;
        const anterior = conexiones.get(jugador.id);
        if (anterior) {
          soltar(anterior);
          anterior.emit('sesion:reemplazada');
        }
        const enGracia = alarmas.restante(`${sala.codigo}:gracia:${jugador.id}`) !== undefined;
        alarmas.cancelar(`${sala.codigo}:gracia:${jugador.id}`);
        alarmas.cancelar(`${sala.codigo}:reserva:${jugador.id}`);
        entrar(socket, sala, jugador.id);
        responder({ ok: true, codigo: sala.codigo, token: jugador.token, jugadorId: jugador.id });
        // Sin conexión anterior ni gracia en curso, el asiento estaba desconectado.
        if (!anterior && !enGracia) {
          io.to(sala.codigo).emit('jugador:reconectado', { jugadorId: jugador.id });
        }
        difundir(sala);
        socket.emit('chat:historial', sala.chat);
        if (!sala.partida) return;
        enviarVista(sala.partida, jugador.id);
        const restante = alarmas.restante(`${sala.codigo}:turno`);
        if (restante === undefined) armarTurno(sala);
        // Quien vuelve en su turno recupera el tiempo de la sala, sin pasar de lo que le quedaba.
        else if (accionAutomatica(sala.partida)?.jugadorId === jugador.id)
          armarTurno(sala, restante);
        else avisarTemporizador(sala, jugador.id);
      }),
    );

    socket.on(
      'sala:salir',
      protegido((responder) => {
        responder(salir(socket) ? { ok: true } : { ok: false, error: 'NO_ESTAS_EN_SALA' });
      }),
    );

    socket.on(
      'partida:iniciar',
      protegido((responder) => {
        const { codigo, jugadorId } = socket.data;
        if (codigo === undefined || jugadorId === undefined) {
          return responder({ ok: false, error: 'NO_ESTAS_EN_SALA' });
        }
        const resultado = registro.iniciarPartida(codigo, jugadorId, semilla());
        if (!resultado.ok) return responder(resultado);
        responder({ ok: true });
        comenzar(resultado.sala, resultado.estado);
      }),
    );

    socket.on(
      'sala:opciones',
      protegido((opciones, responder) => {
        const { codigo, jugadorId } = socket.data;
        if (codigo === undefined || jugadorId === undefined) {
          return responder({ ok: false, error: 'NO_ESTAS_EN_SALA' });
        }
        const resultado = registro.cambiarOpciones(codigo, jugadorId, opciones);
        if (!resultado.ok) return responder(resultado);
        responder({ ok: true });
        difundir(resultado.sala);
      }),
    );

    socket.on(
      'sala:expulsar',
      protegido(({ jugadorId: expulsadoId }, responder) => {
        const { codigo, jugadorId } = socket.data;
        if (codigo === undefined || jugadorId === undefined) {
          return responder({ ok: false, error: 'NO_ESTAS_EN_SALA' });
        }
        const resultado = registro.expulsar(codigo, jugadorId, expulsadoId);
        if (!resultado.ok) return responder(resultado);
        expulsado(codigo, expulsadoId);
        responder({ ok: true });
        difundir(resultado.sala);
      }),
    );

    socket.on(
      'sala:revancha',
      protegido((responder) => {
        const { codigo, jugadorId } = socket.data;
        if (codigo === undefined || jugadorId === undefined) {
          return responder({ ok: false, error: 'NO_ESTAS_EN_SALA' });
        }
        const resultado = registro.aceptarRevancha(codigo, jugadorId, semilla());
        if (!resultado.ok) return responder(resultado);
        responder({ ok: true });
        if (resultado.estado) comenzar(resultado.sala, resultado.estado);
        else difundir(resultado.sala);
      }),
    );

    socket.on(
      'chat:enviar',
      protegido(({ texto }, responder) => {
        const { codigo, jugadorId } = socket.data;
        if (codigo === undefined || jugadorId === undefined) {
          return responder({ ok: false, error: 'NO_ESTAS_EN_SALA' });
        }
        const resultado = registro.enviarMensaje(codigo, jugadorId, texto, reloj.ahora());
        if (!resultado.ok) return responder(resultado);
        responder({ ok: true });
        io.to(codigo).emit('chat:mensaje', resultado.mensaje);
      }),
    );

    socket.on(
      'partida:accion',
      protegido(({ version, accion }, responder) => {
        const { codigo, jugadorId } = socket.data;
        if (codigo === undefined || jugadorId === undefined) {
          return responder({ ok: false, error: 'NO_ESTAS_EN_SALA' });
        }
        const resultado = registro.aplicarAccion(codigo, jugadorId, version, accion);
        if (!resultado.ok) {
          responder(resultado);
          const partida = registro.obtener(codigo)?.partida;
          if (resultado.error === 'VERSION_DESACTUALIZADA' && partida) {
            enviarVista(partida, jugadorId);
          }
          return;
        }
        responder({ ok: true });
        publicar(resultado.sala, resultado.estado, resultado.eventos, false);
      }),
    );

    socket.on(
      'disconnect',
      protegido(() => {
        perderConexion(socket);
      }),
    );
  });
}
