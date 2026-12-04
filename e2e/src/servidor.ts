import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import type { TestProject } from 'vitest/node';

declare module 'vitest' {
  export interface ProvidedContext {
    url: string;
  }
}

const ENTRADA = fileURLToPath(new URL('../../packages/server/dist/index.js', import.meta.url));

/** Puerto que el sistema tiene libre en este momento. */
function puertoLibre(): Promise<number> {
  return new Promise((resolve, reject) => {
    const servidor = createServer();
    servidor.once('error', reject);
    servidor.listen(0, () => {
      const direccion = servidor.address();
      servidor.close(() => {
        if (direccion && typeof direccion === 'object') resolve(direccion.port);
        else reject(new Error('Sin puerto libre'));
      });
    });
  });
}

/** Consulta `/health` hasta que responda, venza el plazo o se cancele. */
async function esperarSalud(url: string, plazoMs: number, senal: AbortSignal): Promise<void> {
  const limite = Date.now() + plazoMs;
  while (Date.now() < limite && !senal.aborted) {
    try {
      const respuesta = await fetch(`${url}/health`);
      if (respuesta.ok) return;
    } catch {
      // Todavía no escucha.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`El servidor no respondió en ${url}/health`);
}

/** Levanta el build del servidor en un puerto libre y lo apaga al terminar las pruebas. */
export default async function levantarServidor(proyecto: TestProject) {
  if (!existsSync(ENTRADA)) {
    throw new Error(`No existe ${ENTRADA}: ejecuta npm run build antes de npm run test:e2e`);
  }
  const puerto = await puertoLibre();
  const url = `http://localhost:${puerto}`;
  const proceso = spawn(process.execPath, [ENTRADA], {
    env: { ...process.env, PORT: String(puerto) },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  // Si Vitest termina sin apagar el servidor (Ctrl+C, SIGTERM), lo mata al salir.
  const matar = () => proceso.kill('SIGKILL');
  process.once('exit', matar);
  const salida = new Promise<void>((resolve) => proceso.once('exit', () => resolve()));
  const fallo = new Promise<never>((_, reject) => {
    proceso.once('error', reject);
    void salida.then(() => reject(new Error('El servidor terminó antes de estar listo')));
  });
  fallo.catch(() => {});
  const cancelar = new AbortController();

  try {
    await Promise.race([esperarSalud(url, 10_000, cancelar.signal), fallo]);
  } catch (error) {
    process.off('exit', matar);
    proceso.kill();
    throw error;
  } finally {
    cancelar.abort();
  }
  proyecto.provide('url', url);

  return async () => {
    process.off('exit', matar);
    const yaTermino = proceso.exitCode !== null || proceso.signalCode !== null;
    proceso.kill();
    await salida;
    if (yaTermino) throw new Error('El servidor terminó durante las pruebas');
  };
}
