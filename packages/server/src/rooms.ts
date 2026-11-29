import { randomUUID } from 'node:crypto';
import {
  createGame,
  type Color,
  type GameState,
  type RoomInfo,
  type RoomSeatInfo,
} from '@gomen/engine';
import {
  findRoomByCode,
  findRoomById,
  findUserById,
  insertRoom,
  listOpenRooms,
  updateRoom,
  type RoomRow,
} from './db.js';

/** seat0 = vermelho (lado 0), seat1 = azul (lado 2, oposto). Configurável aqui. */
export const SEAT_CONFIG: Array<{ color: Color; side: number }> = [
  { color: 'red', side: 0 },
  { color: 'blue', side: 2 },
];

export type RoomResult<T> = { ok: true; data: T } | { ok: false; error: string };

function genCode(): string {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) code += alphabet[Math.floor(Math.random() * alphabet.length)];
  if (findRoomByCode(code)) return genCode();
  return code;
}

export function createRoom(userId: string, name?: string): RoomRow {
  const room: RoomRow = {
    id: randomUUID(),
    code: genCode(),
    name: name?.trim() || 'Sala do Gomen',
    status: 'waiting',
    creator_id: userId,
    seat0_user: userId,
    seat1_user: null,
    state_json: null,
    created_at: Date.now(),
  };
  insertRoom(room);
  return room;
}

export function seatOfUser(room: RoomRow, userId: string): 0 | 1 | null {
  if (room.seat0_user === userId) return 0;
  if (room.seat1_user === userId) return 1;
  return null;
}

export function joinRoom(userId: string, code: string): RoomResult<RoomRow> {
  const room = findRoomByCode(code.toUpperCase().trim());
  if (!room) return { ok: false, error: 'Sala não encontrada.' };

  const existing = seatOfUser(room, userId);
  if (existing !== null) return { ok: true, data: room }; // reconexão

  if (room.seat0_user === null) room.seat0_user = userId;
  else if (room.seat1_user === null) room.seat1_user = userId;
  else return { ok: false, error: 'A sala já tem 2 jogadores.' };

  updateRoom(room);
  return { ok: true, data: room };
}

export function leaveRoom(userId: string, roomId: string): RoomRow | null {
  const room = findRoomById(roomId);
  if (!room) return null;
  const seat = seatOfUser(room, userId);
  if (seat === null) return room;
  // Durante a partida mantemos o assento (permite reconexão). Só libera se ainda aguardando.
  if (room.status === 'waiting') {
    if (seat === 0) room.seat0_user = null;
    else room.seat1_user = null;
    updateRoom(room);
  }
  return room;
}

export function startGame(userId: string, roomId: string, seed?: number): RoomResult<RoomRow> {
  const room = findRoomById(roomId);
  if (!room) return { ok: false, error: 'Sala não encontrada.' };
  if (seatOfUser(room, userId) === null) return { ok: false, error: 'Você não está nesta sala.' };
  if (room.status === 'playing') return { ok: true, data: room };
  if (!room.seat0_user || !room.seat1_user) {
    return { ok: false, error: 'Faltam jogadores para começar.' };
  }
  const state = createGame({
    roomId: room.id,
    seats: [
      { color: SEAT_CONFIG[0]!.color, side: SEAT_CONFIG[0]!.side, userId: room.seat0_user },
      { color: SEAT_CONFIG[1]!.color, side: SEAT_CONFIG[1]!.side, userId: room.seat1_user },
    ],
    ...(seed !== undefined ? { seed } : {}),
  });
  room.state_json = JSON.stringify(state);
  room.status = 'playing';
  updateRoom(room);
  return { ok: true, data: room };
}

export function loadState(room: RoomRow): GameState | null {
  if (!room.state_json) return null;
  return JSON.parse(room.state_json) as GameState;
}

export function saveState(roomId: string, state: GameState): RoomRow | null {
  const room = findRoomById(roomId);
  if (!room) return null;
  room.state_json = JSON.stringify(state);
  if (state.phase === 'finished') room.status = 'finished';
  updateRoom(room);
  return room;
}

function usernameOf(userId: string | null): string | null {
  if (!userId) return null;
  return findUserById(userId)?.username ?? null;
}

export function roomToInfo(room: RoomRow, connected: Set<string>): RoomInfo {
  const seats: RoomSeatInfo[] = [0, 1].map((s) => {
    const userId = s === 0 ? room.seat0_user : room.seat1_user;
    return {
      seat: s as 0 | 1,
      color: SEAT_CONFIG[s]!.color,
      userId,
      username: usernameOf(userId),
      connected: userId ? connected.has(userId) : false,
    };
  });
  return {
    id: room.id,
    code: room.code,
    name: room.name,
    status: room.status,
    seats,
  };
}

export function listRooms(connected: Set<string>): RoomInfo[] {
  return listOpenRooms().map((r) => roomToInfo(r, connected));
}
