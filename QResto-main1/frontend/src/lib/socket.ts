import { io, type Socket } from 'socket.io-client';

const SOCKET_URL = import.meta.env.VITE_API_URL || undefined;

let socket: Socket | null = null;

export function getSocket(): Socket {
  if (!socket) {
    socket = io(SOCKET_URL as string, {
      autoConnect: true,
      transports: ['websocket', 'polling'],
    });
  }
  return socket;
}
