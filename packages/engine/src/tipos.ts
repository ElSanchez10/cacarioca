export type Palo = 'picas' | 'corazones' | 'diamantes' | 'treboles';

/** 1 es el As; 11, 12 y 13 son J, Q y K. */
export type Numero = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13;

export type Carta =
  | { readonly id: string; readonly tipo: 'normal'; readonly palo: Palo; readonly numero: Numero }
  | { readonly id: string; readonly tipo: 'comodin' };

/** Combinaciones que hay que bajar en una ronda. */
/** Escala de las 13 cartas, del As a la K: sucia (palos mezclados, con comodines) o real (un solo palo, sin comodines). */
export type TipoLarga = 'sucia' | 'real';

export interface Contrato {
  readonly trios: number;
  readonly escalas: number;
  /** Si la ronda pide, en lugar de tríos y escalas, una escala de 13. */
  readonly larga?: TipoLarga;
}

/** Punta de una escala: la del número más bajo o la del más alto. */
export type Punta = 'abajo' | 'arriba';

/**
 * Trío o escala válidos. Las cartas de una escala van en orden desde `inicio`, dando la vuelta
 * de la K al As; el comodín conserva el número de su posición.
 */
export type Combinacion =
  | { readonly tipo: 'trio'; readonly numero: Numero; readonly cartas: readonly Carta[] }
  | {
      readonly tipo: 'escala';
      readonly palo: Palo;
      readonly inicio: Numero;
      readonly cartas: readonly Carta[];
    }
  /** Cartas en orden del As a la K; el comodín ocupa el número que falta. */
  | { readonly tipo: 'larga'; readonly larga: TipoLarga; readonly cartas: readonly Carta[] };

export type TipoJuego = Combinacion['tipo'];

/** Combinación bajada a la mesa. */
export type Juego = Combinacion & { readonly id: string; readonly jugadorId: string };

/** Lugar donde cabe una carta de la mano: el juego y, si es escala, la punta. */
export interface Acomodo {
  readonly cartaId: string;
  readonly juegoId: string;
  readonly punta: Punta | null;
}

export interface Jugador {
  readonly id: string;
  readonly nombre: string;
  readonly mano: readonly Carta[];
  /** Si ya bajó el contrato en la ronda actual. */
  readonly bajado: boolean;
  /** Turnos que terminó en la ronda actual. */
  readonly turnos: number;
  /** Puntos acumulados en las rondas terminadas. */
  readonly puntos: number;
  readonly rondasGanadas: number;
}

/**
 * `ronda_terminada` es la pausa entre rondas, con el marcador a la vista; `terminada`, el fin
 * de la partida tras la última ronda.
 */
export type Fase =
  | { readonly tipo: 'jugando' }
  /** Sin ganador (`null`) si la ronda se cerró porque se acabó el mazo. */
  | { readonly tipo: 'ronda_terminada'; readonly ganadorId: string | null }
  | { readonly tipo: 'terminada'; readonly ganadorId: string };

/** Momento del turno: primero se roba y después se baja, acomoda o bota. */
export type Paso = 'robar' | 'jugar';

export interface PuntosJugador {
  readonly jugadorId: string;
  readonly puntos: number;
}

export interface ResultadoRonda {
  readonly ronda: number;
  /** `null` si la ronda se cerró sin ganador porque se acabó el mazo. */
  readonly ganadorId: string | null;
  /** Puntos que sumó cada jugador en la ronda, en el orden de juego. */
  readonly puntos: readonly PuntosJugador[];
}

/** Estado interno del generador sfc32: cuatro enteros de 32 bits sin signo. */
export type EstadoRng = readonly [number, number, number, number];

export interface Estado {
  readonly version: number;
  readonly fase: Fase;
  /** Ronda actual, de 1 a `contratos.length`. */
  readonly ronda: number;
  /** Contrato de cada ronda de esta partida, en orden. */
  readonly contratos: readonly Contrato[];
  readonly jugadores: readonly Jugador[];
  /** Índice en `jugadores` de quien tiene el turno. */
  readonly turno: number;
  /** La carta de arriba es la última. */
  readonly mazo: readonly Carta[];
  /** La carta de arriba es la última. */
  readonly pozo: readonly Carta[];
  readonly juegos: readonly Juego[];
  readonly paso: Paso;
  /** Si quien tiene el turno se bajó en este mismo turno. */
  readonly bajoEsteTurno: boolean;
  readonly resultados: readonly ResultadoRonda[];
  /** Veces que se rebarajó el pozo como mazo en la ronda actual. */
  readonly rebarajadas: number;
  readonly rng: EstadoRng;
}

export type CodigoError =
  | 'JUGADORES_INVALIDOS'
  | 'JUGADOR_NO_EXISTE'
  | 'PARTIDA_TERMINADA'
  | 'FASE_INVALIDA'
  | 'NO_ES_TU_TURNO'
  | 'DEBES_ROBAR'
  | 'YA_ROBASTE'
  | 'MAZO_VACIO'
  | 'POZO_VACIO'
  | 'CARTA_NO_ESTA_EN_MANO'
  | 'PRIMER_TURNO'
  | 'YA_TE_BAJASTE'
  | 'CONTRATO_INCOMPLETO'
  | 'COMBINACION_INVALIDA'
  | 'COMODIN_AL_POZO'
  | 'NO_TE_HAS_BAJADO'
  | 'RECIEN_BAJADO'
  | 'JUEGO_NO_EXISTE'
  | 'NO_CABE';

export type Resultado<T> =
  { readonly ok: true; readonly valor: T } | { readonly ok: false; readonly error: CodigoError };

/** Cartas de la mano que forman un trío o una escala al bajarse. */
export interface GrupoBajada {
  readonly cartaIds: readonly string[];
  /** Punta del comodín si en la escala cabe en las dos. */
  readonly punta?: Punta;
}

export type Accion =
  | { readonly tipo: 'robar_mazo' }
  | { readonly tipo: 'robar_pozo' }
  | { readonly tipo: 'bajarse'; readonly grupos: readonly GrupoBajada[] }
  | {
      readonly tipo: 'acomodar';
      readonly cartaId: string;
      readonly juegoId: string;
      readonly punta?: Punta;
    }
  | { readonly tipo: 'botar'; readonly cartaId: string }
  /** Reparte la ronda siguiente durante la pausa entre rondas. */
  | { readonly tipo: 'siguiente_ronda' };

/** Hechos públicos que produce una acción; nunca incluyen cartas ocultas. */
export type Evento =
  | { readonly tipo: 'robo_mazo'; readonly jugadorId: string }
  | { readonly tipo: 'robo_pozo'; readonly jugadorId: string; readonly carta: Carta }
  | { readonly tipo: 'rebarajado'; readonly cartas: number }
  | { readonly tipo: 'bajo'; readonly jugadorId: string; readonly juegos: readonly Juego[] }
  | {
      readonly tipo: 'acomodo';
      readonly jugadorId: string;
      readonly carta: Carta;
      readonly juegoId: string;
    }
  | { readonly tipo: 'boto'; readonly jugadorId: string; readonly carta: Carta }
  | { readonly tipo: 'turno'; readonly jugadorId: string }
  | { readonly tipo: 'fin_ronda'; readonly resultado: ResultadoRonda }
  | { readonly tipo: 'nueva_ronda'; readonly ronda: number }
  | { readonly tipo: 'fin_partida'; readonly ganadorId: string };

export interface ResultadoAccion {
  readonly estado: Estado;
  readonly eventos: readonly Evento[];
}

export interface JugadorInicial {
  readonly id: string;
  readonly nombre: string;
}

export interface ConfigPartida {
  readonly jugadores: readonly JugadorInicial[];
  readonly semilla: string;
  /** Si se juega la ronda de tres escalas; por defecto, sí. */
  readonly tresEscalas?: boolean;
}

export interface JugadorVisible {
  readonly id: string;
  readonly nombre: string;
  readonly cartas: number;
  readonly bajado: boolean;
  readonly puntos: number;
  readonly rondasGanadas: number;
}

export interface VistaPublica {
  readonly version: number;
  readonly fase: Fase;
  readonly ronda: number;
  readonly contrato: Contrato;
  /** Contrato de cada ronda de esta partida, en orden. */
  readonly contratos: readonly Contrato[];
  readonly jugadorId: string;
  readonly mano: readonly Carta[];
  readonly jugadores: readonly JugadorVisible[];
  readonly turnoDe: string;
  /** Carta de arriba del pozo; `null` si está vacío. */
  readonly pozo: Carta | null;
  readonly cartasMazo: number;
  readonly cartasPozo: number;
  readonly juegos: readonly Juego[];
  readonly paso: Paso;
  readonly puedeRobarMazo: boolean;
  readonly puedeRobarPozo: boolean;
  readonly puedeBajarse: boolean;
  readonly puedeAcomodar: boolean;
  readonly puedeBotar: boolean;
  /** Dónde cabe cada carta de la mano; vacío si no puede acomodar. */
  readonly acomodos: readonly Acomodo[];
  /**
   * Una forma de bajar el contrato con la mano, con combinaciones mínimas; `null` si no puede
   * bajarse ahora o la mano no alcanza.
   */
  readonly bajada: readonly GrupoBajada[] | null;
  readonly resultados: readonly ResultadoRonda[];
}
