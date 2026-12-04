import type { RespuestaSalud } from '@cacarioca/shared';
import express from 'express';
import { randomUUID } from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { relojReal, type Reloj } from './reloj.js';
import { crearRegistroSalas } from './salas/registro.js';
import {
  registrarSalas,
  TIEMPOS_POR_DEFECTO,
  type ServidorJuego,
  type Tiempos,
} from './salas/sockets.js';

const directorio = path.dirname(fileURLToPath(import.meta.url));

export interface OpcionesServidor {
  /** Semilla de cada partida nueva. */
  semilla?: () => string;
  reloj?: Reloj;
  /** Reemplaza algunos de `TIEMPOS_POR_DEFECTO`. */
  tiempos?: Partial<Tiempos>;
}

export function crearServidor({
  semilla = randomUUID,
  reloj = relojReal,
  tiempos,
}: OpcionesServidor = {}) {
  const app = express();
  const servidorHttp = http.createServer(app);
  const io: ServidorJuego = new Server(servidorHttp, { pingInterval: 10_000, pingTimeout: 20_000 });
  const salas = crearRegistroSalas();
  registrarSalas(io, salas, { semilla, reloj, tiempos: { ...TIEMPOS_POR_DEFECTO, ...tiempos } });

  app.get('/health', (_req, res) => {
    const respuesta: RespuestaSalud = { ok: true };
    res.json(respuesta);
  });

  // Sirve el cliente compilado; tanto src/ como dist/ están a la misma profundidad.
  app.use(express.static(path.join(directorio, '../../client/dist')));

  return { app, servidorHttp, io, salas };
}
