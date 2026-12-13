import type { Server as HttpServer } from 'http';
import { Server as SocketIOServer } from 'socket.io';
import { assertRestaurantPermission, verifyTokenAndLoadUser } from '../middleware/auth.js';

let io: SocketIOServer | null = null;

function redactOrderPhone(order: unknown): unknown {
  if (!order || typeof order !== 'object') return order;
  return { ...(order as Record<string, unknown>), customerPhone: '' };
}

export function initSocketIO(httpServer: HttpServer, corsOrigin: string | string[]): SocketIOServer {
  io = new SocketIOServer(httpServer, {
    cors: {
      origin: corsOrigin,
      methods: ['GET', 'POST', 'PUT', 'DELETE'],
      credentials: true,
    },
  });

  io.on('connection', (socket) => {
    socket.on('join:restaurant', (restaurantId: string) => {
      if (typeof restaurantId === 'string' && /^[A-Za-z0-9_-]{2,32}$/.test(restaurantId)) {
        socket.join(`restaurant:${restaurantId}`);
      }
    });

    socket.on('join:table', ({ restaurantId, tableId }: { restaurantId: string; tableId: string }) => {
      if (
        typeof restaurantId === 'string' &&
        typeof tableId === 'string' &&
        /^[A-Za-z0-9_-]{2,32}$/.test(restaurantId) &&
        /^[A-Za-z0-9_-]{2,32}$/.test(tableId)
      ) {
        socket.join(`restaurant:${restaurantId}`);
        socket.join(`table:${restaurantId}:${tableId}`);
      }
    });

    socket.on('join:order', (orderId: string) => {
      if (typeof orderId === 'string' && /^[A-Za-z0-9_-]{2,40}$/.test(orderId)) {
        socket.join(`order:${orderId}`);
      }
    });

    socket.on('join:kitchen', async ({ restaurantId, token }: { restaurantId: string; token?: string }) => {
      if (!restaurantId || !token) return;
      const user = await verifyTokenAndLoadUser(token);
      if (!user) return;
      try {
        await assertRestaurantPermission(user, restaurantId);
        socket.join(`kitchen:${restaurantId}`);
        socket.join(`restaurant:${restaurantId}`);
      } catch {
        // Unauthorized tenant access attempt ignored
      }
    });
  });

  return io;
}

export function getIO(): SocketIOServer | null {
  return io;
}

export function emitMenuEvent(restaurantId: string, event: string, payload: unknown): void {
  if (!io) return;
  io.to(`restaurant:${restaurantId}`).emit(event, payload);
}

export function emitOrderCreated(restaurantId: string, tableOrRoomId: string, order: unknown): void {
  if (!io) return;
  io.to(`kitchen:${restaurantId}`).emit('order:new', order);
  io.to(`table:${restaurantId}:${tableOrRoomId}`).emit('order:new', redactOrderPhone(order));
}

export function emitOrderStatusUpdated(
  restaurantId: string,
  tableOrRoomId: string,
  orderId: string,
  order: unknown
): void {
  if (!io) return;
  const publicOrder = redactOrderPhone(order);
  io.to(`kitchen:${restaurantId}`).emit('order:updated', order);
  io.to(`order:${orderId}`).emit('order:status', publicOrder);
  io.to(`table:${restaurantId}:${tableOrRoomId}`).emit('order:status', publicOrder);
}

export function emitAssistanceEvent(
  restaurantId: string,
  tableOrRoomId: string,
  event: string,
  payload: unknown
): void {
  if (!io) return;
  io.to(`kitchen:${restaurantId}`).emit(event, payload);
  io.to(`table:${restaurantId}:${tableOrRoomId}`).emit(event, payload);
}
