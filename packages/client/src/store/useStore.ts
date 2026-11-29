import { create } from 'zustand';
import type { ClientGameState, LegalMove, Move, RoomInfo } from '@gomen/engine';
import { getSocket, emitAck } from '../lib/socket.js';
import type { PublicUser } from '../lib/api.js';
import { playDraw, playMove, playWin } from '../lib/sound.js';

interface StoreState {
  user: PublicUser | null;
  room: RoomInfo | null;
  game: ClientGameState | null;
  legalMoves: LegalMove[];
  toast: string | null;
  socketReady: boolean;

  setUser: (user: PublicUser | null) => void;
  initSocketListeners: () => void;
  clearRoom: () => void;
  showToast: (msg: string | null) => void;

  createRoom: (name?: string, capacity?: number) => Promise<RoomInfo>;
  joinRoom: (code: string) => Promise<RoomInfo>;
  listRooms: () => Promise<RoomInfo[]>;
  leaveRoom: () => Promise<void>;
  pickCharacter: (character: string) => Promise<RoomInfo>;
  startGame: () => Promise<void>;
  draw: () => Promise<void>;
  move: (move: Move) => Promise<void>;
  skipAfk: () => Promise<void>;
}

let listenersBound = false;

export const useStore = create<StoreState>((set, get) => ({
  user: null,
  room: null,
  game: null,
  legalMoves: [],
  toast: null,
  socketReady: false,

  setUser: (user) => set({ user }),

  initSocketListeners: () => {
    if (listenersBound) return;
    const s = getSocket();
    listenersBound = true;

    s.on('connect', () => set({ socketReady: true }));
    s.on('disconnect', () => set({ socketReady: false }));
    s.on('room:presence', (room) => set({ room }));
    s.on('game:state', (game) => {
      const prev = get().game;
      if (prev) {
        if (game.phase === 'finished' && prev.phase !== 'finished') playWin();
        else if (prev.drawn == null && game.drawn != null) playDraw();
        else if (prev.drawn != null && game.drawn == null) playMove();
      }
      set({ game });
    });
    s.on('game:legalMoves', (legalMoves) => set({ legalMoves }));
    s.on('game:error', ({ message }) => set({ toast: message }));
    s.on('room:closed', ({ reason }) => set({ toast: reason, room: null, game: null }));
  },

  clearRoom: () => set({ room: null, game: null, legalMoves: [] }),
  showToast: (toast) => set({ toast }),

  createRoom: async (name, capacity) => {
    const room = await emitAck<RoomInfo>('room:create', { name, capacity });
    set({ room });
    return room;
  },
  joinRoom: async (code) => {
    const room = await emitAck<RoomInfo>('room:join', { code });
    set({ room });
    return room;
  },
  listRooms: () => emitAck<RoomInfo[]>('room:list'),
  leaveRoom: async () => {
    await emitAck<null>('room:leave');
    get().clearRoom();
  },
  pickCharacter: async (character) => {
    const room = await emitAck<RoomInfo>('room:pickCharacter', { character });
    set({ room });
    return room;
  },
  startGame: async () => {
    await emitAck<null>('game:start');
  },
  draw: async () => {
    await emitAck<null>('game:draw');
  },
  move: async (move) => {
    await emitAck<null>('game:move', { move });
  },
  skipAfk: async () => {
    await emitAck<null>('game:skipAfk');
  },
}));
