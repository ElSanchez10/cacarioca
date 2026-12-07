import { describe, expect, it, vi } from 'vitest';
import { reconectarAlVolver } from './conexion.js';

function crear(conectado: boolean) {
  let visibilidad: DocumentVisibilityState = 'hidden';
  const documento = document.implementation.createHTMLDocument();
  Object.defineProperty(documento, 'visibilityState', { get: () => visibilidad });
  const socket = { connected: conectado, connect: vi.fn(), disconnect: vi.fn() };
  reconectarAlVolver(socket as never, documento);
  return {
    socket,
    cambiar(estado: DocumentVisibilityState) {
      visibilidad = estado;
      documento.dispatchEvent(new Event('visibilitychange'));
    },
  };
}

describe('reconectarAlVolver', () => {
  it('al volver a la pestaña sin conexión reintenta al tiro', () => {
    const { socket, cambiar } = crear(false);

    cambiar('visible');

    expect(socket.disconnect).toHaveBeenCalledOnce();
    expect(socket.connect).toHaveBeenCalledOnce();
    expect(socket.disconnect.mock.invocationCallOrder[0]).toBeLessThan(
      socket.connect.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it('con la conexión viva o al ocultarse no hace nada', () => {
    const conectado = crear(true);
    conectado.cambiar('visible');
    const desconectado = crear(false);
    desconectado.cambiar('hidden');

    expect(conectado.socket.connect).not.toHaveBeenCalled();
    expect(desconectado.socket.connect).not.toHaveBeenCalled();
  });
});
