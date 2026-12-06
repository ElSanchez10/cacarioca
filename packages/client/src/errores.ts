import type { CodigoError, CodigoErrorSala } from '@cacarioca/shared';

export const TEXTO_ERROR_GENERICO = 'Algo salió mal. Intenta de nuevo';

const TEXTOS: Record<CodigoErrorSala | CodigoError, string> = {
  PAYLOAD_INVALIDO: 'Revisa tu nombre y el código',
  SALA_NO_EXISTE: 'No existe una sala con ese código',
  SALA_LLENA: 'La sala está llena',
  NOMBRE_EN_USO: 'Ya hay alguien con ese nombre en la sala',
  YA_EN_SALA: 'Ya estás en una sala',
  NO_ESTAS_EN_SALA: 'Ya no estás en esa sala',
  SOLO_ANFITRION: 'Solo el anfitrión puede hacer eso',
  JUGADORES_INSUFICIENTES: 'Se necesitan al menos 2 jugadores',
  PARTIDA_EN_CURSO: 'La partida ya empezó en esa sala',
  SIN_PARTIDA: TEXTO_ERROR_GENERICO,
  VERSION_DESACTUALIZADA: TEXTO_ERROR_GENERICO,
  SESION_INVALIDA: 'Ya no estás en esa sala',
  JUGADOR_NO_ESTA: 'Ese jugador ya no está en la sala',
  NO_PUEDES_EXPULSARTE: 'No puedes expulsarte a ti mismo',
  SIN_REVANCHA: TEXTO_ERROR_GENERICO,
  CHAT_MUY_SEGUIDO: 'Espera un momento antes de enviar otro mensaje',
  ERROR_INTERNO: TEXTO_ERROR_GENERICO,
  JUGADORES_INVALIDOS: TEXTO_ERROR_GENERICO,
  JUGADOR_NO_EXISTE: TEXTO_ERROR_GENERICO,
  PARTIDA_TERMINADA: 'La partida ya terminó',
  FASE_INVALIDA: 'Ahora no se puede hacer eso',
  NO_ES_TU_TURNO: 'No es tu turno',
  DEBES_ROBAR: 'Primero roba del mazo o del pozo',
  YA_ROBASTE: 'Ya robaste en este turno',
  MAZO_VACIO: 'No quedan cartas en el mazo',
  POZO_VACIO: 'El pozo está vacío',
  CARTA_NO_ESTA_EN_MANO: 'Esa carta ya no está en tu mano',
  PRIMER_TURNO: 'No puedes bajarte en tu primer turno de la ronda',
  YA_TE_BAJASTE: 'Ya te bajaste en esta ronda',
  CONTRATO_INCOMPLETO: 'Tienes que bajar justo lo que pide la ronda',
  COMBINACION_INVALIDA: 'Uno de los grupos no es un trío de 3 cartas ni una escala de 4',
  COMODIN_AL_POZO: 'No puedes botar un comodín',
  NO_TE_HAS_BAJADO: 'Para acomodar primero tienes que bajarte',
  RECIEN_BAJADO: 'Podrás acomodar desde tu próximo turno',
  JUEGO_NO_EXISTE: 'Ese juego ya no está en la mesa',
  NO_CABE: 'Esa carta no cabe en ese juego',
};

export function textoDeError(codigo: string): string {
  return Object.hasOwn(TEXTOS, codigo)
    ? TEXTOS[codigo as keyof typeof TEXTOS]
    : TEXTO_ERROR_GENERICO;
}
