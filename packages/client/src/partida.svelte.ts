import type { Accion, Evento, VistaPublica } from '@cacarioca/shared';
import { TEXTO_ERROR_GENERICO, textoDeError } from './errores.js';
import type { SocketSala } from './sala.svelte.js';
import { nombreJugador, textoEventos } from './textos.js';

export interface Temporizador {
  jugadorId: string;
  /** Instante, según el reloj de la partida, en que vence el tiempo. */
  venceEn: number;
}

/** Lo que se anima de una vez: los eventos de una acción o el reparto inicial. */
export interface Lote {
  eventos: readonly Evento[];
  reparto: boolean;
}

/**
 * Reproduce un lote en la mesa partiendo de `antes` y termina cuando acaban sus animaciones.
 * `despues` es la vista que se mostrará al terminar.
 */
export type Animador = (lote: Lote, antes: VistaPublica, despues: VistaPublica) => Promise<void>;

/** Recibe cada lote al empezar a reproducirse y la vista al aplicarse. */
export interface Oyente {
  alEmpezar(lote: Lote, vista: VistaPublica): void;
  alAplicar(anterior: VistaPublica | null, vista: VistaPublica): void;
}

interface Pendiente extends Lote {
  automatica: boolean;
  vista: VistaPublica | null;
}

/** Si un lote no termina de animarse en este tiempo, se aplica su vista igual. */
const ANIMACION_MAXIMA_MS = 3_000;

/** Con al menos estos lotes esperando detrás del actual, se aplican todos sin animar. */
const LOTES_MAXIMOS = 2;

/** Partida en curso o recién terminada del jugador, y envío de sus acciones. */
export class EstadoPartida {
  vista = $state<VistaPublica | null>(null);
  temporizador = $state<Temporizador | null>(null);
  /** Frase de lo último que pasó en la mesa. */
  ultimaJugada = $state('');
  /** Cambia con cada frase, aunque se repita, para volver a anunciarla. */
  anuncios = $state(0);
  error = $state('');
  enviando = $state(false);
  /** Aviso para la sala de espera cuando alguien sale y la partida se cancela. */
  cancelacion = $state('');
  /** Hay animaciones en curso: la vista mostrada todavía no es la última recibida. */
  animando = $state(false);
  /** Lo registra la mesa mientras está montada. */
  animador: Animador | null = null;
  oyente: Oyente | null = null;
  #pendientes: Pendiente[] = [];
  #procesando = false;
  /** Cambia al descartar la partida, para no aplicar lo que estaba en animación. */
  #generacion = 0;
  #socket: SocketSala;
  #plazoMs: number;
  #ahora: () => number;

  constructor(socket: SocketSala, plazoMs: number, ahora: () => number = Date.now) {
    this.#socket = socket;
    this.#plazoMs = plazoMs;
    this.#ahora = ahora;

    socket.on('partida:vista', (vista) => {
      this.error = '';
      this.cancelacion = '';
      const sinVista = this.#pendientes.find((p) => p.vista === null);
      if (sinVista) sinVista.vista = vista;
      else this.#pendientes.push({ eventos: [], reparto: false, automatica: false, vista });
      void this.#procesar();
    });
    socket.on('partida:eventos', ({ eventos, automatica }) => {
      this.#pendientes.push({ eventos, reparto: false, automatica, vista: null });
    });
    socket.on('partida:temporizador', ({ jugadorId, restanteMs }) => {
      this.temporizador =
        restanteMs === null ? null : { jugadorId, venceEn: this.#ahora() + restanteMs };
    });
    socket.on('jugador:desconectado', ({ jugadorId }) =>
      this.#avisarConexion(jugadorId, 'se desconectó'),
    );
    socket.on('jugador:reconectado', ({ jugadorId }) => this.#avisarConexion(jugadorId, 'volvió'));
    socket.on('partida:cancelada', ({ jugadorId }) => {
      const nombre = this.vista ? nombreJugador(this.vista, jugadorId) : '';
      this.reiniciar();
      this.cancelacion = `${nombre || 'Un jugador'} salió y la partida se canceló`;
    });
  }

  /** Anima el reparto sobre la vista actual, en orden con lo que ya esté pendiente. */
  repartir(): void {
    if (!this.vista) return;
    this.#pendientes.push({ eventos: [], reparto: true, automatica: false, vista: this.vista });
    void this.#procesar();
  }

  /**
   * Reproduce los lotes en orden y aplica la vista de cada uno al terminar su animación. Un lote
   * espera su vista, que el servidor manda justo después de los eventos.
   */
  async #procesar(): Promise<void> {
    if (this.#procesando) return;
    this.#procesando = true;
    const generacion = this.#generacion;
    try {
      let atrasado = false;
      let lote = this.#pendientes[0];
      while (lote?.vista) {
        this.#pendientes.shift();
        const { vista } = lote;
        const anterior = this.vista;
        atrasado ||= this.#pendientes.length >= LOTES_MAXIMOS;
        if (anterior && (lote.eventos.length > 0 || lote.reparto) && !atrasado) {
          if (lote.eventos.length > 0) {
            this.#anunciar(textoEventos(lote.eventos, lote.automatica, vista));
          }
          const animable: Lote = { eventos: lote.eventos, reparto: lote.reparto };
          this.oyente?.alEmpezar(animable, vista);
          if (this.animador) {
            this.animando = true;
            try {
              let plazo: ReturnType<typeof setTimeout> | undefined;
              await Promise.race([
                this.animador(animable, anterior, vista),
                new Promise((resolve) => (plazo = setTimeout(resolve, ANIMACION_MAXIMA_MS))),
              ]).finally(() => clearTimeout(plazo));
            } catch {
              // Una animación interrumpida no impide aplicar la vista.
            }
            if (generacion !== this.#generacion) return;
          }
        } else if (anterior && lote.eventos.length > 0) {
          this.#anunciar(textoEventos(lote.eventos, lote.automatica, vista));
        }
        this.vista = vista;
        this.oyente?.alAplicar(anterior, vista);
        lote = this.#pendientes[0];
      }
    } finally {
      this.animando = false;
      this.#procesando = false;
      if (this.#pendientes[0]?.vista) void this.#procesar();
    }
  }

  /** Segundos enteros que le quedan a quien debe actuar; `null` sin temporizador. */
  segundosRestantes(ahora = this.#ahora()): number | null {
    if (!this.temporizador) return null;
    return Math.max(0, Math.ceil((this.temporizador.venceEn - ahora) / 1000));
  }

  /**
   * Envía la acción con la versión de la vista. Una versión vieja no se informa: el servidor
   * reenvía la vista actual.
   */
  async actuar(accion: Accion): Promise<void> {
    const vista = this.vista;
    if (vista === null || this.enviando || this.animando) return;
    this.error = '';
    this.enviando = true;
    try {
      const respuesta = await this.#socket
        .timeout(this.#plazoMs)
        .emitWithAck('partida:accion', { version: vista.version, accion });
      if (!respuesta.ok && respuesta.error !== 'VERSION_DESACTUALIZADA') {
        this.error = textoDeError(respuesta.error);
      }
    } catch {
      this.error = TEXTO_ERROR_GENERICO;
    } finally {
      this.enviando = false;
    }
  }

  /** Descarta la partida terminada para mostrar la sala de espera. */
  volverASala(): void {
    this.#pendientes = [];
    this.#generacion++;
    this.vista = null;
    this.temporizador = null;
    this.ultimaJugada = '';
    this.error = '';
  }

  reiniciar(): void {
    this.volverASala();
    this.cancelacion = '';
  }

  #avisarConexion(jugadorId: string, hecho: string): void {
    const vista = this.vista;
    if (!vista || vista.fase.tipo === 'terminada' || jugadorId === vista.jugadorId) return;
    this.#anunciar(`${nombreJugador(vista, jugadorId)} ${hecho}`);
  }

  #anunciar(frase: string): void {
    this.ultimaJugada = frase;
    this.anuncios++;
  }
}
