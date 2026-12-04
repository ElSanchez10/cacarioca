import { z } from 'zod';

const LARGO_MAXIMO_ID = 64;
const MAXIMO_GRUPOS = 3;
const MAXIMO_CARTAS_POR_GRUPO = 13;

const id = z.string().min(1).max(LARGO_MAXIMO_ID);
const punta = z.enum(['abajo', 'arriba']);

const grupo = z
  .object({
    cartaIds: z.array(id).min(1).max(MAXIMO_CARTAS_POR_GRUPO).readonly(),
    punta: punta.exactOptional(),
  })
  .readonly();

/** Acciones del motor; una prueba de tipos comprueba que coincide con `Accion`. */
export const esquemaAccion = z.discriminatedUnion('tipo', [
  z.object({ tipo: z.literal('robar_mazo') }).readonly(),
  z.object({ tipo: z.literal('robar_pozo') }).readonly(),
  z
    .object({
      tipo: z.literal('bajarse'),
      grupos: z.array(grupo).min(1).max(MAXIMO_GRUPOS).readonly(),
    })
    .readonly(),
  z
    .object({
      tipo: z.literal('acomodar'),
      cartaId: id,
      juegoId: id,
      punta: punta.exactOptional(),
    })
    .readonly(),
  z.object({ tipo: z.literal('botar'), cartaId: id }).readonly(),
  z.object({ tipo: z.literal('siguiente_ronda') }).readonly(),
]);
