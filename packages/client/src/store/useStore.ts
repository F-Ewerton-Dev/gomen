import { create } from 'zustand';
import {
  getLegalMoves,
  type ClientGameState,
  type GameState,
  type LegalMove,
  type Move,
  type RoomInfo,
  type RoomSeatInfo,
} from '@gomen/engine';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase.js';
import { invokeGame, type PublicUser } from '../lib/api.js';
import { playDraw, playMove, playSlide, playWin } from '../lib/sound.js';

const CHARACTER_SIDE: Record<string, number> = { samurai: 0, kitsune: 1, oni: 2, daruma: 3 };

interface RoomRow {
  id: string;
  code: string;
  name: string;
  status: 'waiting' | 'playing' | 'finished';
  capacity: number;
  creator_id: string;
  seats: Array<{ userId: string; character: string | null }>;
  client_state: ClientGameState | null;
}

interface StoreState {
  user: PublicUser | null;
  room: RoomInfo | null;
  game: ClientGameState | null;
  legalMoves: LegalMove[];
  toast: string | null;

  setUser: (user: PublicUser | null) => void;
  showToast: (msg: string | null) => void;
  clearRoom: () => void;

  createRoom: (name?: string, capacity?: number) => Promise<RoomInfo>;
  joinRoom: (code: string) => Promise<RoomInfo>;
  listRooms: () => Promise<RoomInfo[]>;
  leaveRoom: () => Promise<void>;
  deleteRoom: (roomId: string) => Promise<void>;
  pickCharacter: (character: string) => Promise<RoomInfo>;
  startGame: () => Promise<void>;
  draw: () => Promise<void>;
  move: (move: Move) => Promise<void>;
  skipAfk: () => Promise<void>;
}

// Estado de tempo real (fora do store do React).
let channel: RealtimeChannel | null = null;
let connected = new Set<string>();
const nameCache = new Map<string, string>();

async function resolveNames(ids: string[]): Promise<void> {
  const missing = [...new Set(ids)].filter((id) => id && !nameCache.has(id));
  if (missing.length === 0) return;
  const { data } = await supabase.from('profiles').select('id, username').in('id', missing);
  for (const p of data ?? []) nameCache.set(p.id, p.username);
}

function rowToRoomInfo(row: RoomRow): RoomInfo {
  const seats: RoomSeatInfo[] = row.seats.map((s, i) => ({
    seat: i,
    userId: s.userId,
    username: nameCache.get(s.userId) ?? null,
    character: s.character,
    side: s.character ? (CHARACTER_SIDE[s.character] ?? null) : null,
    connected: connected.has(s.userId),
    isCreator: s.userId === row.creator_id,
  }));
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    status: row.status,
    capacity: row.capacity,
    creatorId: row.creator_id,
    seats,
  };
}

function computeLegal(game: ClientGameState | null): LegalMove[] {
  if (!game) return [];
  try {
    return getLegalMoves(game as unknown as GameState);
  } catch {
    return [];
  }
}

export const useStore = create<StoreState>((set, get) => {
  async function applyRow(row: RoomRow): Promise<void> {
    await resolveNames(row.seats.map((s) => s.userId));
    const prev = get().game;
    const game = row.client_state ?? null;
    if (prev && game) {
      if (game.phase === 'finished' && prev.phase !== 'finished') playWin();
      else if (prev.drawn == null && game.drawn != null) playDraw();
      else if (prev.drawn != null && game.drawn == null) {
        if (game.lastEffect?.slid) playSlide();
        else playMove();
      }
    }
    set({ room: rowToRoomInfo(row), game, legalMoves: computeLegal(game) });
  }

  async function enterRoom(roomId: string): Promise<void> {
    await leaveRealtime();
    const uid = get().user?.id;
    connected = new Set<string>();
    channel = supabase.channel(`room:${roomId}`, {
      config: { presence: { key: uid ?? 'anon' } },
    });
    channel
      .on('presence', { event: 'sync' }, () => {
        connected = new Set(Object.keys(channel!.presenceState()));
        const r = get().room;
        if (r) set({ room: { ...r, seats: r.seats.map((s) => ({ ...s, connected: connected.has(s.userId ?? '') })) } });
      })
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'rooms', filter: `id=eq.${roomId}` },
        (payload) => {
          void applyRow(payload.new as RoomRow);
        },
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED' && uid) void channel!.track({ uid });
      });

    // Estado inicial.
    const { data } = await supabase.from('rooms').select('*').eq('id', roomId).maybeSingle();
    if (data) await applyRow(data as RoomRow);
  }

  async function leaveRealtime(): Promise<void> {
    if (channel) {
      await supabase.removeChannel(channel);
      channel = null;
    }
    connected = new Set<string>();
  }

  return {
    user: null,
    room: null,
    game: null,
    legalMoves: [],
    toast: null,

    setUser: (user) => set({ user }),
    showToast: (toast) => set({ toast }),
    clearRoom: () => {
      void leaveRealtime();
      set({ room: null, game: null, legalMoves: [] });
    },

    createRoom: async (name, capacity) => {
      const room = await invokeGame<RoomInfo>('createRoom', { name, capacity });
      set({ room });
      await enterRoom(room.id);
      return room;
    },
    joinRoom: async (code) => {
      const room = await invokeGame<RoomInfo>('joinRoom', { code });
      set({ room });
      await enterRoom(room.id);
      return room;
    },
    listRooms: async () => {
      const { data } = await supabase
        .from('rooms')
        .select('*')
        .neq('status', 'finished')
        .order('created_at', { ascending: false });
      const rows = (data ?? []) as RoomRow[];
      await resolveNames(rows.flatMap((r) => r.seats.map((s) => s.userId)));
      return rows.map(rowToRoomInfo);
    },
    leaveRoom: async () => {
      const room = get().room;
      if (room) await invokeGame('leaveRoom', { roomId: room.id }).catch(() => undefined);
      get().clearRoom();
    },
    deleteRoom: async (roomId) => {
      await invokeGame('deleteRoom', { roomId });
    },
    pickCharacter: async (character) => {
      const room = get().room;
      if (!room) throw new Error('Você não está numa sala.');
      const updated = await invokeGame<RoomInfo>('pickCharacter', { roomId: room.id, character });
      return updated;
    },
    startGame: async () => {
      const room = get().room;
      if (!room) throw new Error('Você não está numa sala.');
      await invokeGame('startGame', { roomId: room.id });
    },
    draw: async () => {
      const room = get().room;
      if (!room) return;
      await invokeGame('draw', { roomId: room.id });
    },
    move: async (move) => {
      const room = get().room;
      if (!room) return;
      await invokeGame('move', { roomId: room.id, move });
    },
    skipAfk: async () => {
      const room = get().room;
      if (!room) return;
      await invokeGame('skipAfk', { roomId: room.id });
    },
  };
});
