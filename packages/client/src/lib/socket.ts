import { io, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '@gomen/engine';

export type GomenSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

let socket: GomenSocket | null = null;

export function getSocket(): GomenSocket {
  if (!socket) {
    socket = io({
      withCredentials: true,
      autoConnect: true,
      transports: ['websocket', 'polling'],
    }) as GomenSocket;
  }
  return socket;
}

export function disconnectSocket(): void {
  socket?.disconnect();
  socket = null;
}

/** Promise-wrapper para eventos com ack. */
export function emitAck<T>(
  event: keyof ClientToServerEvents,
  ...args: unknown[]
): Promise<T> {
  const s = getSocket();
  return new Promise((resolve, reject) => {
    const cb = (res: { ok: true; data: T } | { ok: false; error: string }) => {
      if (res.ok) resolve(res.data);
      else reject(new Error(res.error));
    };
    // @ts-expect-error — assinatura dinâmica dos eventos com ack
    s.emit(event, ...args, cb);
  });
}
