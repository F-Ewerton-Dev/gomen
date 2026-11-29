import { randomUUID } from 'node:crypto';
import { createGame, type GameState, type RoomInfo, type RoomSeatInfo } from '@gomen/engine';
import {
  findRoomByCode,
  findRoomById,
  findUserById,
  insertRoom,
  listOpenRooms,
  updateRoom,
  type RoomRow,
  type RoomSeat,
} from './db.js';

/** Personagem → lado no tabuleiro. */
export const CHARACTER_SIDE: Record<string, number> = {
  samurai: 0,
  kitsune: 1,
  oni: 2,
  daruma: 3,
};
export const CHARACTERS = Object.keys(CHARACTER_SIDE);

export type RoomResult<T> = { ok: true; data: T } | { ok: false; error: string };

function genCode(): string {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) code += alphabet[Math.floor(Math.random() * alphabet.length)];
  if (findRoomByCode(code)) return genCode();
  return code;
}

function readSeats(room: RoomRow): RoomSeat[] {
  try {
    return JSON.parse(room.seats_json) as RoomSeat[];
  } catch {
    return [];
  }
}

function writeSeats(room: RoomRow, seats: RoomSeat[]): void {
  room.seats_json = JSON.stringify(seats);
}

export function createRoom(userId: string, name: string | undefined, capacity: number): RoomRow {
  const cap = Math.min(4, Math.max(2, Math.floor(capacity || 2)));
  const seats: RoomSeat[] = [{ userId, character: null }];
  const room: RoomRow = {
    id: randomUUID(),
    code: genCode(),
    name: name?.trim() || 'Sala do Gomen',
    status: 'waiting',
    creator_id: userId,
    capacity: cap,
    seats_json: JSON.stringify(seats),
    state_json: null,
    created_at: Date.now(),
  };
  insertRoom(room);
  return room;
}

export function seatOfUser(room: RoomRow, userId: string): number | null {
  const seats = readSeats(room);
  const idx = seats.findIndex((s) => s.userId === userId);
  return idx === -1 ? null : idx;
}

export function joinRoom(userId: string, code: string): RoomResult<RoomRow> {
  const room = findRoomByCode(code.toUpperCase().trim());
  if (!room) return { ok: false, error: 'Sala não encontrada.' };
  const seats = readSeats(room);
  if (seats.some((s) => s.userId === userId)) return { ok: true, data: room }; // reconexão
  if (seats.length >= room.capacity) return { ok: false, error: 'A sala já está cheia.' };
  if (room.status !== 'waiting') return { ok: false, error: 'A partida já começou.' };
  seats.push({ userId, character: null });
  writeSeats(room, seats);
  updateRoom(room);
  return { ok: true, data: room };
}

export function pickCharacter(
  userId: string,
  roomId: string,
  character: string,
): RoomResult<RoomRow> {
  const room = findRoomById(roomId);
  if (!room) return { ok: false, error: 'Sala não encontrada.' };
  if (room.status !== 'waiting') return { ok: false, error: 'A partida já começou.' };
  if (!CHARACTERS.includes(character)) return { ok: false, error: 'Personagem inválido.' };
  const seats = readSeats(room);
  const myIdx = seats.findIndex((s) => s.userId === userId);
  if (myIdx === -1) return { ok: false, error: 'Você não está nesta sala.' };
  if (seats.some((s, i) => i !== myIdx && s.character === character)) {
    return { ok: false, error: 'Esse personagem já foi escolhido.' };
  }
  // Ordem: só pode escolher depois que todos os assentos anteriores escolheram.
  for (let i = 0; i < myIdx; i++) {
    if (!seats[i]!.character) return { ok: false, error: 'Aguarde os jogadores anteriores escolherem.' };
  }
  seats[myIdx]!.character = character;
  writeSeats(room, seats);
  updateRoom(room);
  return { ok: true, data: room };
}

export function leaveRoom(userId: string, roomId: string): RoomRow | null {
  const room = findRoomById(roomId);
  if (!room) return null;
  if (room.status === 'waiting') {
    const seats = readSeats(room).filter((s) => s.userId !== userId);
    writeSeats(room, seats);
    updateRoom(room);
  }
  return room;
}

export function startGame(userId: string, roomId: string, seed?: number): RoomResult<RoomRow> {
  const room = findRoomById(roomId);
  if (!room) return { ok: false, error: 'Sala não encontrada.' };
  if (seatOfUser(room, userId) === null) return { ok: false, error: 'Você não está nesta sala.' };
  if (room.status === 'playing') return { ok: true, data: room };
  const seats = readSeats(room);
  if (seats.length < 2) return { ok: false, error: 'São necessários pelo menos 2 jogadores.' };
  if (seats.length < room.capacity) return { ok: false, error: 'Faltam jogadores para começar.' };
  if (seats.some((s) => !s.character)) {
    return { ok: false, error: 'Todos precisam escolher um personagem.' };
  }
  const state = createGame({
    roomId: room.id,
    seats: seats.map((s) => ({
      color: s.character!,
      side: CHARACTER_SIDE[s.character!]!,
      userId: s.userId,
    })),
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
  const seatRows = readSeats(room);
  const seats: RoomSeatInfo[] = seatRows.map((s, i) => ({
    seat: i,
    userId: s.userId,
    username: usernameOf(s.userId),
    character: s.character,
    side: s.character ? (CHARACTER_SIDE[s.character] ?? null) : null,
    connected: connected.has(s.userId),
    isCreator: s.userId === room.creator_id,
  }));
  return {
    id: room.id,
    code: room.code,
    name: room.name,
    status: room.status,
    capacity: room.capacity,
    creatorId: room.creator_id,
    seats,
  };
}

export function listRooms(connected: Set<string>): RoomInfo[] {
  return listOpenRooms().map((r) => roomToInfo(r, connected));
}
