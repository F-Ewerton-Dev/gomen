// Edge Function "game" — autoridade do jogo no Supabase.
// Recebe ações (criar sala, entrar, escolher peão, comprar, mover, pular...),
// roda o engine e grava o estado. Clientes recebem o novo estado via Realtime
// na tabela `rooms` (coluna client_state, sem o baralho).
//
// Deploy: supabase functions deploy game
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.47.10';
import {
  applyMove,
  createGame,
  drawCard,
  skipTurn,
  toClientState,
  type GameState,
  type Move,
} from '../_shared/engine/index.js';

const CHARACTER_SIDE: Record<string, number> = { samurai: 0, kitsune: 1, oni: 2, daruma: 3 };
const CHARACTERS = Object.keys(CHARACTER_SIDE);

interface Seat {
  userId: string;
  character: string | null;
}

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders },
  });
}
const ok = (data: unknown) => json({ ok: true, data });
const err = (message: string, status = 400) => json({ ok: false, error: message }, status);

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

function genCodePart(): string {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 4; i++) s += alphabet[Math.floor(Math.random() * alphabet.length)];
  return s;
}

async function usernames(ids: string[]): Promise<Record<string, string>> {
  const unique = [...new Set(ids.filter(Boolean))];
  if (unique.length === 0) return {};
  const { data } = await admin.from('profiles').select('id, username').in('id', unique);
  const map: Record<string, string> = {};
  for (const r of data ?? []) map[r.id] = r.username;
  return map;
}

async function roomInfo(room: Record<string, unknown>): Promise<unknown> {
  const seats = (room.seats as Seat[]) ?? [];
  const names = await usernames(seats.map((s) => s.userId));
  return {
    id: room.id,
    code: room.code,
    name: room.name,
    status: room.status,
    capacity: room.capacity,
    creatorId: room.creator_id,
    seats: seats.map((s, i) => ({
      seat: i,
      userId: s.userId,
      username: names[s.userId] ?? null,
      character: s.character,
      side: s.character ? (CHARACTER_SIDE[s.character] ?? null) : null,
      connected: false, // presença é resolvida no cliente (Realtime Presence)
      isCreator: s.userId === room.creator_id,
    })),
  };
}

async function loadRoom(id: string) {
  const { data } = await admin.from('rooms').select('*').eq('id', id).maybeSingle();
  return data;
}

async function loadFull(roomId: string): Promise<GameState | null> {
  const { data } = await admin
    .from('room_secrets')
    .select('full_state')
    .eq('room_id', roomId)
    .maybeSingle();
  return (data?.full_state as GameState) ?? null;
}

async function saveState(roomId: string, state: GameState): Promise<void> {
  const status = state.phase === 'finished' ? 'finished' : 'playing';
  await admin
    .from('rooms')
    .update({ client_state: toClientState(state), status, updated_at: new Date().toISOString() })
    .eq('id', roomId);
  await admin.from('room_secrets').upsert({ room_id: roomId, full_state: state });
}

function seatOf(room: Record<string, unknown>, userId: string): number {
  const seats = (room.seats as Seat[]) ?? [];
  return seats.findIndex((s) => s.userId === userId);
}

async function touchRoom(roomId: string, patch: Record<string, unknown>): Promise<void> {
  await admin
    .from('rooms')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', roomId);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    const jwt = (req.headers.get('Authorization') ?? '').replace('Bearer ', '');
    const userClient = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: `Bearer ${jwt}` } },
      auth: { persistSession: false },
    });
    const {
      data: { user },
    } = await userClient.auth.getUser();
    if (!user) return err('Não autenticado.', 401);
    const uid = user.id;

    const body = await req.json().catch(() => ({}));
    const action = body.action as string;

    switch (action) {
      // ───── Salas ─────
      case 'createRoom': {
        const cap = Math.min(4, Math.max(2, Math.floor(body.capacity ?? 2)));
        let code = genCodePart();
        for (let i = 0; i < 5; i++) {
          const { data } = await admin.from('rooms').select('id').eq('code', code).maybeSingle();
          if (!data) break;
          code = genCodePart();
        }
        const { data, error } = await admin
          .from('rooms')
          .insert({
            code,
            name: (body.name as string)?.trim() || 'Sala do Gomen',
            status: 'waiting',
            capacity: cap,
            creator_id: uid,
            seats: [{ userId: uid, character: null }],
          })
          .select('*')
          .single();
        if (error) return err(error.message);
        return ok(await roomInfo(data));
      }

      case 'joinRoom': {
        const { data: room } = await admin
          .from('rooms')
          .select('*')
          .eq('code', String(body.code ?? '').toUpperCase().trim())
          .maybeSingle();
        if (!room) return err('Sala não encontrada.');
        const seats = (room.seats as Seat[]) ?? [];
        if (!seats.some((s) => s.userId === uid)) {
          if (room.status !== 'waiting') return err('A partida já começou.');
          if (seats.length >= room.capacity) return err('A sala já está cheia.');
          seats.push({ userId: uid, character: null });
          await touchRoom(room.id, { seats });
          room.seats = seats;
        }
        return ok(await roomInfo(room));
      }

      case 'leaveRoom': {
        const room = await loadRoom(body.roomId);
        if (!room) return err('Sala não encontrada.');
        if (room.status === 'waiting') {
          const seats = (room.seats as Seat[]).filter((s) => s.userId !== uid);
          await touchRoom(room.id, { seats });
          room.seats = seats;
        }
        return ok(await roomInfo(room));
      }

      case 'deleteRoom': {
        const room = await loadRoom(body.roomId);
        if (!room) return ok(null); // já não existe
        if (room.creator_id !== uid) return err('Só quem criou a sala pode apagá-la.');
        await admin.from('rooms').delete().eq('id', room.id); // room_secrets cai por cascade
        return ok(null);
      }

      case 'pickCharacter': {
        const room = await loadRoom(body.roomId);
        if (!room) return err('Sala não encontrada.');
        if (room.status !== 'waiting') return err('A partida já começou.');
        const ch = body.character as string;
        if (!CHARACTERS.includes(ch)) return err('Personagem inválido.');
        const seats = room.seats as Seat[];
        const mine = seats.findIndex((s) => s.userId === uid);
        if (mine === -1) return err('Você não está nesta sala.');
        if (seats.some((s, i) => i !== mine && s.character === ch))
          return err('Esse personagem já foi escolhido.');
        for (let i = 0; i < mine; i++)
          if (!seats[i].character) return err('Aguarde os jogadores anteriores escolherem.');
        seats[mine].character = ch;
        await touchRoom(room.id, { seats });
        return ok(await roomInfo(room));
      }

      case 'startGame': {
        const room = await loadRoom(body.roomId);
        if (!room) return err('Sala não encontrada.');
        if (seatOf(room, uid) === -1) return err('Você não está nesta sala.');
        if (room.status === 'playing') return ok(await roomInfo(room));
        const seats = room.seats as Seat[];
        if (seats.length < 2) return err('São necessários pelo menos 2 jogadores.');
        if (seats.length < room.capacity) return err('Faltam jogadores para começar.');
        if (seats.some((s) => !s.character)) return err('Todos precisam escolher um personagem.');
        const state = createGame({
          roomId: room.id,
          seats: seats.map((s) => ({
            color: s.character!,
            side: CHARACTER_SIDE[s.character!]!,
            userId: s.userId,
          })),
        });
        await saveState(room.id, state);
        const fresh = await loadRoom(room.id);
        return ok(await roomInfo(fresh));
      }

      // ───── Jogo ─────
      case 'draw':
      case 'move':
      case 'skipAfk': {
        const room = await loadRoom(body.roomId);
        if (!room) return err('Sala não encontrada.');
        const seat = seatOf(room, uid);
        if (seat === -1) return err('Você não é jogador desta sala.');
        const state = await loadFull(room.id);
        if (!state || state.phase === 'finished') return err('A partida não está em andamento.');

        if (action === 'draw') {
          if (state.current !== seat) return err('Não é a sua vez.');
          if (state.phase !== 'draw') return err('Não é hora de comprar.');
          await saveState(room.id, drawCard(state));
        } else if (action === 'move') {
          if (state.current !== seat) return err('Não é a sua vez.');
          if (state.phase !== 'move') return err('Compre uma carta primeiro.');
          const res = applyMove(state, body.move as Move);
          if (!res.ok) return err(res.reason);
          await saveState(room.id, res.state);
        } else {
          // skipAfk: só quando NÃO é a sua vez (o da vez está ausente).
          if (state.current === seat) return err('É a sua vez — jogue você mesmo.');
          await saveState(room.id, skipTurn(state));
        }
        return ok(null);
      }

      default:
        return err('Ação desconhecida.');
    }
  } catch (e) {
    return err(`Erro interno: ${(e as Error).message}`, 500);
  }
});
