// Contrato de eventos Socket.IO entre cliente e servidor (seção 5 do CLAUDE.md).
// Fica no engine por ser só tipos (sem dependências), compartilhado pelos dois lados.

import type { Color, LegalMove, Move } from './types.js';
import type { ClientGameState } from './rules.js';

export interface PublicUser {
  id: string;
  username: string;
}

export interface RoomSeatInfo {
  seat: 0 | 1;
  color: Color;
  userId: string | null;
  username: string | null;
  connected: boolean;
}

export interface RoomInfo {
  id: string;
  code: string;
  name: string;
  status: 'waiting' | 'playing' | 'finished';
  seats: RoomSeatInfo[];
}

export type Ack<T> = (res: { ok: true; data: T } | { ok: false; error: string }) => void;

export interface ClientToServerEvents {
  'room:create': (payload: { name?: string }, ack: Ack<RoomInfo>) => void;
  'room:join': (payload: { code: string }, ack: Ack<RoomInfo>) => void;
  'room:leave': (ack: Ack<null>) => void;
  'room:list': (ack: Ack<RoomInfo[]>) => void;
  'game:start': (ack: Ack<null>) => void;
  'game:draw': (ack: Ack<null>) => void;
  'game:move': (payload: { move: Move }, ack: Ack<null>) => void;
}

export interface ServerToClientEvents {
  'game:state': (state: ClientGameState) => void;
  'game:legalMoves': (moves: LegalMove[]) => void;
  'game:error': (payload: { message: string }) => void;
  'room:presence': (room: RoomInfo) => void;
  'room:closed': (payload: { reason: string }) => void;
}
