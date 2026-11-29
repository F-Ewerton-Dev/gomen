import type { Server, Socket } from 'socket.io';
import {
  getLegalMoves,
  drawCard,
  applyMove,
  skipTurn,
  toClientState,
  type ClientToServerEvents,
  type ServerToClientEvents,
  type GameState,
} from '@gomen/engine';
import { getUserFromToken } from './auth.js';
import { findRoomById, type RoomRow } from './db.js';
import {
  createRoom,
  joinRoom,
  leaveRoom,
  listRooms,
  loadState,
  pickCharacter,
  roomToInfo,
  saveState,
  seatOfUser,
  startGame,
} from './rooms.js';

interface SocketData {
  userId: string;
  username: string;
  roomId?: string;
}

type GomenServer = Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;
type GomenSocket = Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;

/** Contagem de sockets por usuário (presença). */
const socketsByUser = new Map<string, number>();

function connectedSet(): Set<string> {
  const set = new Set<string>();
  for (const [userId, n] of socketsByUser) if (n > 0) set.add(userId);
  return set;
}

function markConnected(userId: string): void {
  socketsByUser.set(userId, (socketsByUser.get(userId) ?? 0) + 1);
}

function markDisconnected(userId: string): void {
  const n = (socketsByUser.get(userId) ?? 1) - 1;
  if (n <= 0) socketsByUser.delete(userId);
  else socketsByUser.set(userId, n);
}

function parseCookies(header?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

/** Envia presença + estado + jogadas legais para todos na sala. */
function broadcastRoom(io: GomenServer, room: RoomRow): void {
  io.to(room.id).emit('room:presence', roomToInfo(room, connectedSet()));
  const state = loadState(room);
  if (state) {
    io.to(room.id).emit('game:state', toClientState(state));
    io.to(room.id).emit('game:legalMoves', getLegalMoves(state));
  }
}

export function registerSocketHandlers(io: GomenServer): void {
  // Autenticação por cookie no handshake.
  io.use((socket, nextFn) => {
    const cookies = parseCookies(socket.handshake.headers.cookie);
    const user = getUserFromToken(cookies['gomen_session']);
    if (!user) return nextFn(new Error('Não autenticado'));
    socket.data.userId = user.id;
    socket.data.username = user.username;
    nextFn();
  });

  io.on('connection', (socket: GomenSocket) => {
    const userId = socket.data.userId;
    markConnected(userId);

    socket.on('room:list', (ack) => {
      ack({ ok: true, data: listRooms(connectedSet()) });
    });

    socket.on('room:create', (payload, ack) => {
      const room = createRoom(userId, payload?.name, payload?.capacity ?? 2);
      joinSocketToRoom(socket, room.id);
      ack({ ok: true, data: roomToInfo(room, connectedSet()) });
      broadcastRoom(io, room);
    });

    socket.on('room:join', (payload, ack) => {
      const res = joinRoom(userId, payload.code);
      if (!res.ok) return ack({ ok: false, error: res.error });
      joinSocketToRoom(socket, res.data.id);
      ack({ ok: true, data: roomToInfo(res.data, connectedSet()) });
      broadcastRoom(io, res.data);
    });

    socket.on('room:pickCharacter', (payload, ack) => {
      const roomId = socket.data.roomId;
      if (!roomId) return ack({ ok: false, error: 'Entre numa sala primeiro.' });
      const res = pickCharacter(userId, roomId, payload.character);
      if (!res.ok) return ack({ ok: false, error: res.error });
      ack({ ok: true, data: roomToInfo(res.data, connectedSet()) });
      broadcastRoom(io, res.data);
    });

    socket.on('room:leave', (ack) => {
      const roomId = socket.data.roomId;
      if (roomId) {
        const room = leaveRoom(userId, roomId);
        socket.leave(roomId);
        socket.data.roomId = undefined;
        if (room) broadcastRoom(io, room);
      }
      ack({ ok: true, data: null });
    });

    socket.on('game:start', (ack) => {
      const roomId = socket.data.roomId;
      if (!roomId) return ack({ ok: false, error: 'Entre numa sala primeiro.' });
      const res = startGame(userId, roomId);
      if (!res.ok) return ack({ ok: false, error: res.error });
      ack({ ok: true, data: null });
      broadcastRoom(io, res.data);
    });

    socket.on('game:draw', (ack) => {
      withGame(socket, ack, (state, seat) => {
        if (state.current !== seat) return { error: 'Não é a sua vez.' };
        if (state.phase !== 'draw') return { error: 'Não é hora de comprar.' };
        return { next: drawCard(state) };
      });
    });

    socket.on('game:move', (payload, ack) => {
      withGame(socket, ack, (state, seat) => {
        if (state.current !== seat) return { error: 'Não é a sua vez.' };
        if (state.phase !== 'move') return { error: 'Compre uma carta primeiro.' };
        const res = applyMove(state, payload.move);
        if (!res.ok) return { error: res.reason };
        return { next: res.state };
      });
    });

    socket.on('game:skipAfk', (ack) => {
      const roomId = socket.data.roomId;
      if (!roomId) return ack({ ok: false, error: 'Você não está numa sala.' });
      const room = findRoomById(roomId);
      if (!room) return ack({ ok: false, error: 'Sala não encontrada.' });
      if (seatOfUser(room, userId) === null) {
        return ack({ ok: false, error: 'Você não é jogador desta sala.' });
      }
      const state = loadState(room);
      if (!state || state.phase === 'finished') {
        return ack({ ok: false, error: 'A partida não está em andamento.' });
      }
      const currentUserId = state.players[state.current]?.userId ?? null;
      if (currentUserId === userId) {
        return ack({ ok: false, error: 'É a sua vez — jogue você mesmo.' });
      }
      if (currentUserId && connectedSet().has(currentUserId)) {
        return ack({ ok: false, error: 'O jogador da vez está online.' });
      }
      const saved = saveState(roomId, skipTurn(state));
      ack({ ok: true, data: null });
      if (saved) broadcastRoom(io, saved);
    });

    socket.on('disconnect', () => {
      markDisconnected(userId);
      const roomId = socket.data.roomId;
      if (roomId) {
        const room = findRoomById(roomId);
        if (room) {
          io.to(roomId).emit('room:presence', roomToInfo(room, connectedSet()));
        }
      }
    });
  });

  function joinSocketToRoom(socket: GomenSocket, roomId: string): void {
    if (socket.data.roomId && socket.data.roomId !== roomId) {
      socket.leave(socket.data.roomId);
    }
    socket.join(roomId);
    socket.data.roomId = roomId;
  }

  /** Carrega estado, valida assento, aplica a transição e persiste. */
  function withGame(
    socket: GomenSocket,
    ack: (res: { ok: true; data: null } | { ok: false; error: string }) => void,
    fn: (state: GameState, seat: number) => { next: GameState } | { error: string },
  ): void {
    const roomId = socket.data.roomId;
    if (!roomId) return ack({ ok: false, error: 'Você não está numa sala.' });
    const room = findRoomById(roomId);
    if (!room) return ack({ ok: false, error: 'Sala não encontrada.' });
    const seat = seatOfUser(room, socket.data.userId);
    if (seat === null) return ack({ ok: false, error: 'Você não é jogador desta sala.' });
    const state = loadState(room);
    if (!state) return ack({ ok: false, error: 'A partida não começou.' });

    const result = fn(state, seat);
    if ('error' in result) {
      socket.emit('game:error', { message: result.error });
      return ack({ ok: false, error: result.error });
    }
    const saved = saveState(roomId, result.next);
    ack({ ok: true, data: null });
    if (saved) broadcastRoom(io, saved);
  }
}
