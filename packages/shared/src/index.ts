export * from './juego.js';
export * from './salas.js';
export * from './salud.js';
/** Funciones puras del motor que el cliente usa para mostrar la mesa, sin reimplementar reglas. */
export {
  comodinEnPunta,
  CONTRATOS,
  formarEscala,
  formarLarga,
  formarTrio,
  numerosDe,
  RONDAS,
  validarBajada,
} from '@cacarioca/engine';
export type {
  Accion,
  Acomodo,
  Carta,
  CodigoError,
  Combinacion,
  Contrato,
  Evento,
  Fase,
  GrupoBajada,
  Juego,
  JugadorVisible,
  Numero,
  Palo,
  Paso,
  Punta,
  PuntosJugador,
  ResultadoBajada,
  ResultadoRonda,
  TipoJuego,
  TipoLarga,
  VistaPublica,
} from '@cacarioca/engine';
