import {
  LARGO_MAXIMO_MENSAJE,
  LARGO_MAXIMO_NOMBRE,
  type ClientToServerEvents,
  type CodigoErrorSala,
  type MensajeChat,
  type OpcionesSala,
  type RespuestaEntrada,
  type RespuestaSimple,
  type ServerToClientEvents,
  type VistaSala,
} from '@cacarioca/shared';
import type { Socket } from 'socket.io-client';
import { TEXTO_ERROR_GENERICO, textoDeError } from './errores.js';
import { codigoCompleto, normalizarCodigo, quitarInvitacion } from './invitacion.js';
import { EstadoPartida } from './partida.svelte.js';
import { borrarSesion, guardarSesion, leerSesion, type Sesion } from './sesion.js';
import { EstadoSonido } from './sonido.svelte.js';

export type SocketSala = Socket<ServerToClientEvents, ClientToServerEvents>;

const PLAZO_RESPUESTA_MS = 5_000;
/** El aviso de que no hay conexión aparece solo si el corte dura más que esto. */
const DEMORA_AVISO_SIN_CONEXION_MS = 2_000;
/** Mensajes de chat que se conservan; el servidor guarda los mismos. */
const MENSAJES_VISIBLES = 50;

export type Campo = 'nombre' | 'codigo';

const CAMPO_DEL_ERROR: Partial<Record<CodigoErrorSala, Campo>> = {
  NOMBRE_EN_USO: 'nombre',
  SALA_NO_EXISTE: 'codigo',
  SALA_LLENA: 'codigo',
  PARTIDA_EN_CURSO: 'codigo',
};

/** Sala en la que está el jugador, su chat y las operaciones sobre ella. */
export class EstadoSala {
  vista = $state<VistaSala | null>(null);
  jugadorId = $state<string | null>(null);
  error = $state('');
  /** Campo del formulario de entrada al que se refiere `error`. */
  campoConError = $state<Campo | null>(null);
  enviando = $state(false);
  sinConexion = $state(false);
  /** Lleva sin conexión más que la demora del aviso. */
  avisoSinConexion = $state(false);
  /** Código de la invitación con la que se abrió la página; se descarta al entrar a una sala. */
  invitacion = $state('');
  /** Último nombre con el que se entró a una sala. */
  nombreGuardado = $state('');
  /** Mensajes de la sala, del más viejo al más nuevo. */
  chat = $state<MensajeChat[]>([]);
  enviandoChat = $state(false);
  errorChat = $state('');
  errorOpciones = $state('');
  errorExpulsar = $state('');
  errorRevancha = $state('');
  readonly partida: EstadoPartida;
  readonly sonido: EstadoSonido;
  #socket: SocketSala;
  #sesion: Sesion | null;
  #demoraAviso: ReturnType<typeof setTimeout> | undefined;

  constructor(socket: SocketSala, invitacion = '', sonido = new EstadoSonido()) {
    this.#socket = socket;
    this.partida = new EstadoPartida(socket, PLAZO_RESPUESTA_MS);
    this.sonido = sonido;
    this.partida.oyente = sonido;
    this.invitacion = invitacion;
    this.#sesion = leerSesion();
    this.nombreGuardado = this.#sesion?.nombre ?? '';
    this.enviando = this.#sesion !== null;

    socket.on('connect', () => {
      clearTimeout(this.#demoraAviso);
      this.#demoraAviso = undefined;
      this.sinConexion = false;
      this.avisoSinConexion = false;
      void this.#reconectar();
    });
    socket.on('disconnect', () => this.#perderConexion());
    socket.on('connect_error', () => this.#perderConexion());
    socket.on('sala:estado', (vista) => {
      this.vista = vista;
      this.limpiarError();
      if (vista.enPartida) {
        this.errorOpciones = '';
        this.errorExpulsar = '';
        this.errorRevancha = '';
      }
    });
    socket.on('sala:cerrada', () => this.#quitarSala('La sala se cerró por inactividad'));
    socket.on('sesion:reemplazada', () => this.#quitarSala('Abriste esta sala en otra pestaña'));
    socket.on('sala:expulsado', () => this.#quitarSala('El anfitrión te sacó de la sala'));
    socket.on('chat:historial', (mensajes) => {
      this.chat = mensajes.slice(-MENSAJES_VISIBLES);
    });
    socket.on('chat:mensaje', (mensaje) => {
      this.chat = [...this.chat, mensaje].slice(-MENSAJES_VISIBLES);
    });
  }

  #perderConexion(): void {
    this.sinConexion = true;
    this.#demoraAviso ??= setTimeout(() => {
      this.avisoSinConexion = true;
    }, DEMORA_AVISO_SIN_CONEXION_MS);
  }

  get enSala(): boolean {
    return this.vista !== null && this.jugadorId !== null;
  }

  get soyAnfitrion(): boolean {
    return this.vista !== null && this.vista.anfitrionId === this.jugadorId;
  }

  crear(nombre: string): Promise<void> {
    const limpio = this.#validarNombre(nombre);
    if (limpio === null) return Promise.resolve();
    return this.#entrar(limpio, () =>
      this.#socket.timeout(PLAZO_RESPUESTA_MS).emitWithAck('sala:crear', { nombre: limpio }),
    );
  }

  unirse(codigo: string, nombre: string): Promise<void> {
    const limpio = this.#validarNombre(nombre);
    if (limpio === null) return Promise.resolve();
    const normalizado = normalizarCodigo(codigo);
    if (!codigoCompleto(normalizado)) {
      this.#fallar('El código tiene 5 caracteres', 'codigo');
      return Promise.resolve();
    }
    return this.#entrar(limpio, () =>
      this.#socket
        .timeout(PLAZO_RESPUESTA_MS)
        .emitWithAck('sala:unirse', { codigo: normalizado, nombre: limpio }),
    );
  }

  dejarInvitacion(): void {
    this.#descartarInvitacion();
    this.limpiarError();
  }

  limpiarError(): void {
    this.error = '';
    this.campoConError = null;
  }

  async iniciar(): Promise<void> {
    this.limpiarError();
    this.enviando = true;
    try {
      const respuesta = await this.#socket
        .timeout(PLAZO_RESPUESTA_MS)
        .emitWithAck('partida:iniciar');
      if (!respuesta.ok) this.error = textoDeError(respuesta.error);
    } catch {
      this.error = TEXTO_ERROR_GENERICO;
    } finally {
      this.enviando = false;
    }
  }

  limpiarErrorChat(): void {
    this.errorChat = '';
  }

  /** Devuelve si el servidor aceptó el mensaje. */
  async enviarMensaje(texto: string): Promise<boolean> {
    // El servidor rechaza los caracteres de control; se cambian por espacios.
    const limpio = texto.replace(/\p{Cc}/gu, ' ').trim();
    if (limpio.length === 0 || limpio.length > LARGO_MAXIMO_MENSAJE || this.enviandoChat) {
      return false;
    }
    this.errorChat = '';
    this.enviandoChat = true;
    try {
      return await this.#pedir(
        () =>
          this.#socket.timeout(PLAZO_RESPUESTA_MS).emitWithAck('chat:enviar', { texto: limpio }),
        (error) => (this.errorChat = error),
      );
    } finally {
      this.enviandoChat = false;
    }
  }

  async cambiarOpciones(opciones: OpcionesSala): Promise<boolean> {
    this.errorOpciones = '';
    return this.#pedirEnviando(
      () => this.#socket.timeout(PLAZO_RESPUESTA_MS).emitWithAck('sala:opciones', opciones),
      (error) => (this.errorOpciones = error),
    );
  }

  async expulsar(jugadorId: string): Promise<boolean> {
    this.errorExpulsar = '';
    return this.#pedirEnviando(
      () => this.#socket.timeout(PLAZO_RESPUESTA_MS).emitWithAck('sala:expulsar', { jugadorId }),
      (error) => (this.errorExpulsar = error),
    );
  }

  async aceptarRevancha(): Promise<boolean> {
    this.errorRevancha = '';
    return this.#pedirEnviando(
      () => this.#socket.timeout(PLAZO_RESPUESTA_MS).emitWithAck('sala:revancha'),
      (error) => (this.errorRevancha = error),
    );
  }

  /** Sale aunque el servidor no responda: el asiento se libera solo al vencer la reserva. */
  async salir(): Promise<void> {
    this.enviando = true;
    try {
      if (!this.sinConexion) {
        await this.#socket.timeout(PLAZO_RESPUESTA_MS).emitWithAck('sala:salir');
      }
    } catch {
      // Sin respuesta, el cliente sale igual.
    } finally {
      this.enviando = false;
      this.#quitarSala('');
    }
  }

  /** Devuelve si el servidor aceptó el pedido; si no, pasa el texto del error a `fallar`. */
  async #pedir(
    pedido: () => Promise<RespuestaSimple>,
    fallar: (error: string) => void,
  ): Promise<boolean> {
    try {
      const respuesta = await pedido();
      if (respuesta.ok) return true;
      fallar(textoDeError(respuesta.error));
    } catch {
      fallar(TEXTO_ERROR_GENERICO);
    }
    return false;
  }

  /** Como `#pedir`, con `enviando` activo mientras espera la respuesta. */
  async #pedirEnviando(
    pedido: () => Promise<RespuestaSimple>,
    fallar: (error: string) => void,
  ): Promise<boolean> {
    if (this.enviando) return false;
    this.enviando = true;
    try {
      return await this.#pedir(pedido, fallar);
    } finally {
      this.enviando = false;
    }
  }

  #validarNombre(nombre: string): string | null {
    const limpio = nombre.trim();
    if (limpio.length === 0 || limpio.length > LARGO_MAXIMO_NOMBRE) {
      this.#fallar(`Escribe tu nombre (hasta ${LARGO_MAXIMO_NOMBRE} caracteres)`, 'nombre');
      return null;
    }
    return limpio;
  }

  #fallar(error: string, campo: Campo | null): void {
    this.error = error;
    this.campoConError = campo;
  }

  async #entrar(nombre: string, pedir: () => Promise<RespuestaEntrada>): Promise<void> {
    this.limpiarError();
    this.enviando = true;
    try {
      const respuesta = await pedir();
      if (!respuesta.ok) {
        // El servidor ya la tiene en una sala que el cliente no conoce: sale para poder reintentar.
        if (respuesta.error === 'YA_EN_SALA') await this.#salirSinEsperar();
        this.#fallar(textoDeError(respuesta.error), CAMPO_DEL_ERROR[respuesta.error] ?? null);
        return;
      }
      this.#sesion = { codigo: respuesta.codigo, token: respuesta.token, nombre };
      guardarSesion(this.#sesion);
      this.nombreGuardado = nombre;
      this.jugadorId = respuesta.jugadorId;
      this.#descartarInvitacion();
    } catch {
      this.error = TEXTO_ERROR_GENERICO;
    } finally {
      this.enviando = false;
    }
  }

  /** Con sesión guardada, cada conexión nueva vuelve a ocupar el mismo asiento. */
  async #reconectar(): Promise<void> {
    const sesion = this.#sesion;
    if (sesion === null) return;
    this.enviando = true;
    try {
      const respuesta = await this.#socket
        .timeout(PLAZO_RESPUESTA_MS)
        .emitWithAck('sala:reconectar', { codigo: sesion.codigo, token: sesion.token });
      if (respuesta.ok) {
        this.jugadorId = respuesta.jugadorId;
        this.limpiarError();
        this.#descartarInvitacion();
      } else {
        this.#quitarSala(textoDeError('SESION_INVALIDA'));
      }
    } catch {
      this.error = TEXTO_ERROR_GENERICO;
    } finally {
      this.enviando = false;
    }
  }

  #descartarInvitacion(): void {
    quitarInvitacion();
    this.invitacion = '';
  }

  async #salirSinEsperar(): Promise<void> {
    try {
      await this.#socket.timeout(PLAZO_RESPUESTA_MS).emitWithAck('sala:salir');
    } catch {
      // Si no responde, el próximo intento vuelve a recibir el mismo error.
    }
  }

  #quitarSala(error: string): void {
    borrarSesion();
    this.#sesion = null;
    this.vista = null;
    this.jugadorId = null;
    this.chat = [];
    this.errorChat = '';
    this.errorOpciones = '';
    this.errorExpulsar = '';
    this.errorRevancha = '';
    this.partida.reiniciar();
    this.#fallar(error, null);
  }
}
