import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { crearServidor } from './app.js';

describe('servidor', () => {
  let cerrar: (() => Promise<void>) | undefined;

  afterEach(async () => {
    await cerrar?.();
    cerrar = undefined;
  });

  async function iniciar(): Promise<string> {
    const { servidorHttp, io } = crearServidor();
    cerrar = () => new Promise<void>((resolve) => io.close(() => resolve()));
    await new Promise<void>((resolve) => servidorHttp.listen(0, resolve));
    const { port } = servidorHttp.address() as AddressInfo;
    return `http://localhost:${port}`;
  }

  it('responde ok en /health como JSON', async () => {
    const base = await iniciar();

    const respuesta = await fetch(`${base}/health`);

    expect(respuesta.status).toBe(200);
    expect(respuesta.headers.get('content-type')).toContain('application/json');
    expect(await respuesta.json()).toEqual({ ok: true });
  });

  it('acepta el saludo inicial de Socket.IO', async () => {
    const base = await iniciar();

    const respuesta = await fetch(`${base}/socket.io/?EIO=4&transport=polling`);

    expect(respuesta.status).toBe(200);
    expect(await respuesta.text()).toContain('"sid"');
  });
});
