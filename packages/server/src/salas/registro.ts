import { aplicar, iniciarPartida, type Accion, type Estado, type Evento } from '@cacarioca/engine';
import {
  ALFABETO_CODIGO,
  LARGO_CODIGO,
  MAXIMO_JUGADORES,
  MINIMO_JUGADORES,
  OPCIONES_SALA_POR_DEFECTO,
  type CodigoErrorSala,
  type MensajeChat,
  type OpcionesSala,
  type RespuestaAccion,
  type VistaSala,
} from '@cacarioca/shared';
import { randomInt, randomUUID } from 'node:crypto';

/** Mensajes de chat que guarda cada sala. */
export const MENSAJES_GUARDADOS = 50;
/** Cada jugador puede enviar hasta `MENSAJES_POR_VENTANA` mensajes cada `VENTANA_CHAT_MS`. */
export const MENSAJES_POR_VENTANA = 3;
export const VENTANA_CHAT_MS = 5_000;

export interface JugadorEnSala {
  id: string;
  nombre: string;
  token: string;
  conectado: boolean;
  /** Instantes de sus últimos mensajes de chat, para limitar la frecuencia. */
  envios: number[];
}

export interface Sala {
  codigo: string;
  /** En orden de entrada; el primero es el anfitrión. */
  jugadores: JugadorEnSala[];
  /** Partida en curso; `null` en la sala de espera. */
  partida: Estado | null;
  opciones: OpcionesSala;
  /** Quienes aceptaron jugar otra vez; `null` si no hay una partida terminada que repetir. */
  revancha: string[] | null;
  /** Ganador de la última partida terminada; la siguiente empieza por quien lo sigue. */
  ganadorAnterior: string | null;
  /** Últimos mensajes, del más viejo al más nuevo. */
  chat: MensajeChat[];
  siguienteMensaje: number;
}

export type ResultadoSala =
  { ok: true; sala: Sala; jugador: JugadorEnSala } | { ok: false; error: CodigoErrorSala };

export type ResultadoInicio =
  { ok: true; sala: Sala; estado: Estado } | { ok: false; error: CodigoErrorSala };

export type ResultadoCambio = { ok: true; sala: Sala } | { ok: false; error: CodigoErrorSala };

/** `estado` es la partida nueva si con este voto aceptaron todos. */
export type ResultadoRevancha =
  { ok: true; sala: Sala; estado: Estado | null } | { ok: false; error: CodigoErrorSala };

export type ResultadoMensaje =
  { ok: true; sala: Sala; mensaje: MensajeChat } | { ok: false; error: CodigoErrorSala };

export type ResultadoAccionSala =
  | { ok: true; sala: Sala; estado: Estado; eventos: readonly Evento[] }
  | Extract<RespuestaAccion, { ok: false }>;

export type RegistroSalas = ReturnType<typeof crearRegistroSalas>;

/** Registro en memoria de las salas; `azar(n)` devuelve un entero entre 0 y n - 1. */
export function crearRegistroSalas(azar: (maximo: number) => number = randomInt) {
  const salas = new Map<string, Sala>();

  function nuevoCodigo(): string {
    let codigo: string;
    do {
      codigo = '';
      for (let i = 0; i < LARGO_CODIGO; i++)
        codigo += ALFABETO_CODIGO.charAt(azar(ALFABETO_CODIGO.length));
    } while (salas.has(codigo));
    return codigo;
  }

  function nuevoJugador(nombre: string): JugadorEnSala {
    return { id: randomUUID(), nombre, token: randomUUID(), conectado: true, envios: [] };
  }

  /** Sala de espera del anfitrión `jugadorId`, o el error que impide cambiarla. */
  function salaDelAnfitrion(
    codigo: string,
    jugadorId: string,
  ): { ok: true; sala: Sala } | { ok: false; error: CodigoErrorSala } {
    const sala = salas.get(codigo);
    if (!sala) return { ok: false, error: 'SALA_NO_EXISTE' };
    if (sala.jugadores[0]?.id !== jugadorId) return { ok: false, error: 'SOLO_ANFITRION' };
    if (sala.partida) return { ok: false, error: 'PARTIDA_EN_CURSO' };
    return { ok: true, sala };
  }

  /** Si entra o sale alguien, los que aceptaron la revancha tienen que volver a aceptarla. */
  function reiniciarRevancha(sala: Sala): void {
    if (sala.revancha) sala.revancha = [];
  }

  /**
   * Empieza una partida. El primero en jugar es quien sigue, en orden de entrada, al ganador
   * anterior o, si no lo hay o ya no está, al anfitrión.
   */
  function empezar(sala: Sala, semilla: string): Estado {
    const ganador = sala.jugadores.findIndex((j) => j.id === sala.ganadorAnterior);
    const inicio = (ganador === -1 ? 0 : ganador) + 1;
    const orden = [...sala.jugadores.slice(inicio), ...sala.jugadores.slice(0, inicio)];
    const resultado = iniciarPartida({
      jugadores: orden.map(({ id, nombre }) => ({ id, nombre })),
      semilla,
      tresEscalas: sala.opciones.tresEscalas,
    });
    if (!resultado.ok) throw new Error(`No se pudo iniciar la partida: ${resultado.error}`);
    sala.partida = resultado.valor;
    sala.revancha = null;
    return resultado.valor;
  }

  return {
    crear(nombre: string): { sala: Sala; jugador: JugadorEnSala } {
      const jugador = nuevoJugador(nombre);
      const sala: Sala = {
        codigo: nuevoCodigo(),
        jugadores: [jugador],
        partida: null,
        opciones: { ...OPCIONES_SALA_POR_DEFECTO },
        revancha: null,
        ganadorAnterior: null,
        chat: [],
        siguienteMensaje: 1,
      };
      salas.set(sala.codigo, sala);
      return { sala, jugador };
    },

    unirse(codigo: string, nombre: string): ResultadoSala {
      const sala = salas.get(codigo);
      if (!sala) return { ok: false, error: 'SALA_NO_EXISTE' };
      if (sala.partida) return { ok: false, error: 'PARTIDA_EN_CURSO' };
      if (sala.jugadores.length >= MAXIMO_JUGADORES) return { ok: false, error: 'SALA_LLENA' };
      const minusculas = nombre.toLowerCase();
      if (sala.jugadores.some((j) => j.nombre.toLowerCase() === minusculas)) {
        return { ok: false, error: 'NOMBRE_EN_USO' };
      }
      const jugador = nuevoJugador(nombre);
      sala.jugadores.push(jugador);
      reiniciarRevancha(sala);
      return { ok: true, sala, jugador };
    },

    /**
     * Quita al jugador y cancela la partida en curso; si la sala queda vacía la elimina y
     * devuelve `undefined`.
     */
    salir(codigo: string, jugadorId: string): Sala | undefined {
      const sala = salas.get(codigo);
      if (!sala) return undefined;
      sala.jugadores = sala.jugadores.filter((j) => j.id !== jugadorId);
      sala.partida = null;
      reiniciarRevancha(sala);
      if (sala.jugadores.length > 0) return sala;
      salas.delete(codigo);
      return undefined;
    },

    /** Marca conectado el asiento del token. */
    reconectar(codigo: string, token: string): ResultadoSala {
      const sala = salas.get(codigo);
      if (!sala) return { ok: false, error: 'SALA_NO_EXISTE' };
      const jugador = sala.jugadores.find((j) => j.token === token);
      if (!jugador) return { ok: false, error: 'SESION_INVALIDA' };
      jugador.conectado = true;
      return { ok: true, sala, jugador };
    },

    /** Marca desconectado el asiento; sigue en la sala hasta que salga. */
    desconectar(codigo: string, jugadorId: string): Sala | undefined {
      const sala = salas.get(codigo);
      const jugador = sala?.jugadores.find((j) => j.id === jugadorId);
      if (!jugador) return undefined;
      jugador.conectado = false;
      return sala;
    },

    eliminar(codigo: string): void {
      salas.delete(codigo);
    },

    obtener(codigo: string): Sala | undefined {
      return salas.get(codigo);
    },

    iniciarPartida(codigo: string, jugadorId: string, semilla: string): ResultadoInicio {
      const sala = salas.get(codigo);
      if (!sala) return { ok: false, error: 'SALA_NO_EXISTE' };
      if (sala.jugadores[0]?.id !== jugadorId) return { ok: false, error: 'SOLO_ANFITRION' };
      if (sala.partida) return { ok: false, error: 'PARTIDA_EN_CURSO' };
      if (sala.jugadores.length < MINIMO_JUGADORES) {
        return { ok: false, error: 'JUGADORES_INSUFICIENTES' };
      }
      return { ok: true, sala, estado: empezar(sala, semilla) };
    },

    /** Solo el anfitrión, en la sala de espera. */
    cambiarOpciones(codigo: string, jugadorId: string, opciones: OpcionesSala): ResultadoCambio {
      const resultado = salaDelAnfitrion(codigo, jugadorId);
      if (!resultado.ok) return resultado;
      resultado.sala.opciones = { ...opciones };
      return resultado;
    },

    /** Solo el anfitrión, en la sala de espera, y a otro jugador. */
    expulsar(codigo: string, anfitrionId: string, jugadorId: string): ResultadoCambio {
      const resultado = salaDelAnfitrion(codigo, anfitrionId);
      if (!resultado.ok) return resultado;
      const { sala } = resultado;
      if (jugadorId === anfitrionId) return { ok: false, error: 'NO_PUEDES_EXPULSARTE' };
      if (!sala.jugadores.some((j) => j.id === jugadorId)) {
        return { ok: false, error: 'JUGADOR_NO_ESTA' };
      }
      sala.jugadores = sala.jugadores.filter((j) => j.id !== jugadorId);
      reiniciarRevancha(sala);
      return resultado;
    },

    /** Registra el voto; si con él aceptaron todos los de la sala, empieza la partida. */
    aceptarRevancha(codigo: string, jugadorId: string, semilla: string): ResultadoRevancha {
      const sala = salas.get(codigo);
      if (!sala) return { ok: false, error: 'SALA_NO_EXISTE' };
      if (sala.partida) return { ok: false, error: 'PARTIDA_EN_CURSO' };
      if (!sala.jugadores.some((j) => j.id === jugadorId)) {
        return { ok: false, error: 'NO_ESTAS_EN_SALA' };
      }
      if (!sala.revancha) return { ok: false, error: 'SIN_REVANCHA' };
      if (!sala.revancha.includes(jugadorId)) sala.revancha.push(jugadorId);
      const revancha = sala.revancha;
      const todos =
        sala.jugadores.length >= MINIMO_JUGADORES &&
        sala.jugadores.every((j) => revancha.includes(j.id));
      return { ok: true, sala, estado: todos ? empezar(sala, semilla) : null };
    },

    /** Agrega el mensaje si el autor no superó el límite de frecuencia; `ahora` en ms. */
    enviarMensaje(
      codigo: string,
      jugadorId: string,
      texto: string,
      ahora: number,
    ): ResultadoMensaje {
      const sala = salas.get(codigo);
      if (!sala) return { ok: false, error: 'SALA_NO_EXISTE' };
      const autor = sala.jugadores.find((j) => j.id === jugadorId);
      if (!autor) return { ok: false, error: 'NO_ESTAS_EN_SALA' };
      autor.envios = autor.envios.filter((instante) => ahora - instante < VENTANA_CHAT_MS);
      if (autor.envios.length >= MENSAJES_POR_VENTANA) {
        return { ok: false, error: 'CHAT_MUY_SEGUIDO' };
      }
      autor.envios.push(ahora);
      const mensaje: MensajeChat = {
        id: sala.siguienteMensaje++,
        jugadorId,
        nombre: autor.nombre,
        texto,
      };
      sala.chat.push(mensaje);
      if (sala.chat.length > MENSAJES_GUARDADOS) sala.chat.shift();
      return { ok: true, sala, mensaje };
    },

    /**
     * Aplica la acción si `version` es la de la partida. Si la partida termina, la sala vuelve a
     * la espera; el estado final se devuelve igual. Es síncrona: entre leer y guardar la partida
     * no se procesa otra acción de la sala.
     */
    aplicarAccion(
      codigo: string,
      jugadorId: string,
      version: number,
      accion: Accion,
    ): ResultadoAccionSala {
      const sala = salas.get(codigo);
      if (!sala) return { ok: false, error: 'SALA_NO_EXISTE' };
      if (!sala.partida) return { ok: false, error: 'SIN_PARTIDA' };
      if (version !== sala.partida.version) {
        return { ok: false, error: 'VERSION_DESACTUALIZADA' };
      }
      const resultado = aplicar(sala.partida, jugadorId, accion);
      if (!resultado.ok) return resultado;
      const { estado, eventos } = resultado.valor;
      sala.partida = estado.fase.tipo === 'terminada' ? null : estado;
      if (estado.fase.tipo === 'terminada') {
        sala.ganadorAnterior = estado.fase.ganadorId;
        sala.revancha = [];
      }
      return { ok: true, sala, estado, eventos };
    },

    cantidad(): number {
      return salas.size;
    },
  };
}

export function vistaSala(sala: Sala): VistaSala {
  return {
    codigo: sala.codigo,
    anfitrionId: sala.jugadores[0]?.id ?? '',
    enPartida: sala.partida !== null,
    jugadores: sala.jugadores.map(({ id, nombre, conectado }) => ({ id, nombre, conectado })),
    opciones: { ...sala.opciones },
    revancha: sala.revancha && [...sala.revancha],
  };
}
