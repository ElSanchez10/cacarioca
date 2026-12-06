import {
  JUGADORES_MAX,
  JUGADORES_MIN,
  type CodigoError,
  type Evento,
  type VistaPublica,
} from '@cacarioca/engine';
import { z } from 'zod';
import { esquemaAccion } from './accion.js';

export const MINIMO_JUGADORES = JUGADORES_MIN;
export const MAXIMO_JUGADORES = JUGADORES_MAX;
export const LARGO_MAXIMO_NOMBRE = 16;
export const LARGO_CODIGO = 5;
const LARGO_MAXIMO_TOKEN = 64;
const LARGO_MAXIMO_ID = 64;
export const LARGO_MAXIMO_MENSAJE = 200;
/** Tiempos de turno que puede elegir el anfitrión; 0 es sin límite. */
export const SEGUNDOS_TURNO = [0, 15, 30, 60] as const;
/** Sin caracteres que se confunden al dictar el código (0/O, 1/I). */
export const ALFABETO_CODIGO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const nombre = z.string().trim().min(1).max(LARGO_MAXIMO_NOMBRE);
const codigo = z
  .string()
  .trim()
  .toUpperCase()
  .regex(new RegExp(`^[${ALFABETO_CODIGO}]{${LARGO_CODIGO}}$`));
const token = z.string().min(1).max(LARGO_MAXIMO_TOKEN);
/** Una sola línea: sin saltos de línea ni otros caracteres de control. */
const textoChat = z
  .string()
  .trim()
  .min(1)
  .max(LARGO_MAXIMO_MENSAJE)
  .regex(/^\P{Cc}*$/u);
const opcionesSala = z.object({
  segundosTurno: z.literal(SEGUNDOS_TURNO),
  /** Si se juega la ronda de tres escalas. */
  tresEscalas: z.boolean().default(true),
});

/** Argumentos de cada evento del cliente, sin contar la función de respuesta. */
export const ESQUEMAS_EVENTOS = {
  'sala:crear': z.tuple([z.object({ nombre })]),
  'sala:unirse': z.tuple([z.object({ codigo, nombre })]),
  'sala:reconectar': z.tuple([z.object({ codigo, token })]),
  'sala:salir': z.tuple([]),
  'partida:iniciar': z.tuple([]),
  'partida:accion': z.tuple([z.object({ version: z.int().min(0), accion: esquemaAccion })]),
  'sala:opciones': z.tuple([opcionesSala]),
  'sala:expulsar': z.tuple([z.object({ jugadorId: z.string().min(1).max(LARGO_MAXIMO_ID) })]),
  'sala:revancha': z.tuple([]),
  'chat:enviar': z.tuple([z.object({ texto: textoChat })]),
} as const;

export type DatosCrearSala = z.infer<(typeof ESQUEMAS_EVENTOS)['sala:crear']>[0];
export type DatosUnirseSala = z.infer<(typeof ESQUEMAS_EVENTOS)['sala:unirse']>[0];
export type DatosReconectar = z.infer<(typeof ESQUEMAS_EVENTOS)['sala:reconectar']>[0];
export type DatosAccion = z.infer<(typeof ESQUEMAS_EVENTOS)['partida:accion']>[0];
export type DatosExpulsar = z.infer<(typeof ESQUEMAS_EVENTOS)['sala:expulsar']>[0];
export type DatosChat = z.infer<(typeof ESQUEMAS_EVENTOS)['chat:enviar']>[0];
export type OpcionesSala = z.infer<typeof opcionesSala>;
export type SegundosTurno = OpcionesSala['segundosTurno'];

export const OPCIONES_SALA_POR_DEFECTO: OpcionesSala = {
  segundosTurno: 0,
  tresEscalas: true,
};

export type CodigoErrorSala =
  | 'PAYLOAD_INVALIDO'
  | 'SALA_NO_EXISTE'
  | 'SALA_LLENA'
  | 'NOMBRE_EN_USO'
  | 'YA_EN_SALA'
  | 'NO_ESTAS_EN_SALA'
  | 'SOLO_ANFITRION'
  | 'JUGADORES_INSUFICIENTES'
  | 'PARTIDA_EN_CURSO'
  | 'SIN_PARTIDA'
  | 'VERSION_DESACTUALIZADA'
  | 'SESION_INVALIDA'
  | 'JUGADOR_NO_ESTA'
  | 'NO_PUEDES_EXPULSARTE'
  | 'SIN_REVANCHA'
  | 'CHAT_MUY_SEGUIDO'
  | 'ERROR_INTERNO';

export interface RespuestaError {
  ok: false;
  error: CodigoErrorSala;
}

export type RespuestaEntrada =
  { ok: true; codigo: string; token: string; jugadorId: string } | RespuestaError;

export type RespuestaSimple = { ok: true } | RespuestaError;

/** Los errores del motor llegan con su propio código. */
export type RespuestaAccion = { ok: true } | RespuestaError | { ok: false; error: CodigoError };

export interface JugadorSala {
  id: string;
  nombre: string;
  conectado: boolean;
}

export interface VistaSala {
  codigo: string;
  anfitrionId: string;
  enPartida: boolean;
  /** En orden de entrada. */
  jugadores: JugadorSala[];
  opciones: OpcionesSala;
  /** Quienes aceptaron jugar otra vez; `null` si no hay una partida terminada que repetir. */
  revancha: string[] | null;
}

export interface MensajeChat {
  /** Creciente dentro de la sala. */
  id: number;
  jugadorId: string;
  nombre: string;
  texto: string;
}

export interface ClientToServerEvents {
  'sala:crear': (datos: DatosCrearSala, responder: (respuesta: RespuestaEntrada) => void) => void;
  'sala:unirse': (datos: DatosUnirseSala, responder: (respuesta: RespuestaEntrada) => void) => void;
  'sala:reconectar': (
    datos: DatosReconectar,
    responder: (respuesta: RespuestaEntrada) => void,
  ) => void;
  'sala:salir': (responder: (respuesta: RespuestaSimple) => void) => void;
  'partida:iniciar': (responder: (respuesta: RespuestaSimple) => void) => void;
  'partida:accion': (datos: DatosAccion, responder: (respuesta: RespuestaAccion) => void) => void;
  'sala:opciones': (
    opciones: OpcionesSala,
    responder: (respuesta: RespuestaSimple) => void,
  ) => void;
  'sala:expulsar': (datos: DatosExpulsar, responder: (respuesta: RespuestaSimple) => void) => void;
  'sala:revancha': (responder: (respuesta: RespuestaSimple) => void) => void;
  'chat:enviar': (datos: DatosChat, responder: (respuesta: RespuestaSimple) => void) => void;
}

export interface ServerToClientEvents {
  'sala:estado': (vista: VistaSala) => void;
  /** La sala se eliminó por inactividad; quien la recibe ya no está en ella. */
  'sala:cerrada': () => void;
  /** El asiento se abrió en otra conexión; esta ya no está en la sala. */
  'sesion:reemplazada': () => void;
  /** El anfitrión sacó de la sala a quien la recibe. */
  'sala:expulsado': () => void;
  /** Últimos mensajes de la sala; se envía al entrar o volver a ella. */
  'chat:historial': (mensajes: MensajeChat[]) => void;
  'chat:mensaje': (mensaje: MensajeChat) => void;
  'jugador:desconectado': (datos: { jugadorId: string }) => void;
  'jugador:reconectado': (datos: { jugadorId: string }) => void;
  /** Vista personal; solo la recibe su jugador. */
  'partida:vista': (vista: VistaPublica) => void;
  /** Eventos de la acción que llevó la partida a `version`; `automatica` si la aplicó el servidor. */
  'partida:eventos': (datos: {
    version: number;
    eventos: readonly Evento[];
    automatica: boolean;
  }) => void;
  /**
   * Tiempo que le queda a `jugadorId` para actuar, medido al enviar la partida en `version`;
   * `null` si su turno no tiene límite.
   */
  'partida:temporizador': (datos: {
    jugadorId: string;
    version: number;
    restanteMs: number | null;
  }) => void;
  'partida:cancelada': (datos: { jugadorId: string }) => void;
}
