import type { Socket } from 'socket.io-client';

type SocketReconectable = Pick<Socket, 'connected' | 'connect' | 'disconnect'>;

/**
 * Al volver a la pestaña sin conexión, reintenta al tiro en vez de esperar el siguiente
 * reintento automático, que tras un rato en segundo plano puede tardar varios segundos.
 */
export function reconectarAlVolver(socket: SocketReconectable, documento: Document = document) {
  documento.addEventListener('visibilitychange', () => {
    if (documento.visibilityState === 'visible' && !socket.connected) {
      socket.disconnect();
      socket.connect();
    }
  });
}
