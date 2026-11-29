import { supabase, emailForUsername } from './supabase.js';

export interface PublicUser {
  id: string;
  username: string;
}

export interface FriendsData {
  friends: PublicUser[];
  incoming: PublicUser[];
  outgoing: PublicUser[];
}

async function currentUid(): Promise<string | null> {
  const { data } = await supabase.auth.getUser();
  return data.user?.id ?? null;
}

async function profileOf(id: string): Promise<PublicUser | null> {
  const { data } = await supabase.from('profiles').select('id, username').eq('id', id).maybeSingle();
  return data ?? null;
}

function pair(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a];
}

export const api = {
  async register(username: string, password: string): Promise<{ user: PublicUser }> {
    const email = emailForUsername(username);
    const { data, error } = await supabase.auth.signUp({ email, password });
    if (error) throw new Error(traduzir(error.message));
    const user = data.user;
    if (!user) throw new Error('Não foi possível criar a conta.');
    const { error: pErr } = await supabase
      .from('profiles')
      .insert({ id: user.id, username: username.trim() });
    if (pErr) {
      throw new Error(
        pErr.code === '23505' ? 'Esse usuário já existe.' : traduzir(pErr.message),
      );
    }
    return { user: { id: user.id, username: username.trim() } };
  },

  async login(username: string, password: string): Promise<{ user: PublicUser }> {
    const email = emailForUsername(username);
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw new Error('Usuário ou senha incorretos.');
    const prof = (await profileOf(data.user.id)) ?? { id: data.user.id, username };
    return { user: prof };
  },

  async logout(): Promise<{ ok: true }> {
    await supabase.auth.signOut();
    return { ok: true };
  },

  async me(): Promise<{ user: PublicUser }> {
    const uid = await currentUid();
    if (!uid) throw new Error('Não autenticado.');
    const prof = await profileOf(uid);
    if (!prof) throw new Error('Perfil não encontrado.');
    return { user: prof };
  },

  async status(): Promise<{ requireInvite: boolean; open: boolean }> {
    return { requireInvite: false, open: true };
  },

  // ───────── Amigos ─────────
  async friends(): Promise<FriendsData> {
    const uid = await currentUid();
    if (!uid) return { friends: [], incoming: [], outgoing: [] };
    const { data: fr } = await supabase.from('friendships').select('a, b');
    const { data: reqs } = await supabase.from('friend_requests').select('from_user, to_user');
    const friendIds = (fr ?? []).map((r) => (r.a === uid ? r.b : r.a));
    const incomingIds = (reqs ?? []).filter((r) => r.to_user === uid).map((r) => r.from_user);
    const outgoingIds = (reqs ?? []).filter((r) => r.from_user === uid).map((r) => r.to_user);
    const all = [...new Set([...friendIds, ...incomingIds, ...outgoingIds])];
    const { data: profs } = all.length
      ? await supabase.from('profiles').select('id, username').in('id', all)
      : { data: [] as PublicUser[] };
    const map = new Map((profs ?? []).map((p) => [p.id, p as PublicUser]));
    const toUsers = (ids: string[]) =>
      ids.map((id) => map.get(id)).filter((u): u is PublicUser => !!u);
    return {
      friends: toUsers(friendIds),
      incoming: toUsers(incomingIds),
      outgoing: toUsers(outgoingIds),
    };
  },

  async friendRequest(username: string): Promise<{ ok: true; status: string }> {
    const uid = await currentUid();
    if (!uid) throw new Error('Não autenticado.');
    const { data: target } = await supabase
      .from('profiles')
      .select('id, username')
      .ilike('username', username.trim())
      .maybeSingle();
    if (!target) throw new Error('Usuário não encontrado.');
    if (target.id === uid) throw new Error('Você não pode se adicionar.');

    const [a, b] = pair(uid, target.id);
    const { data: already } = await supabase
      .from('friendships')
      .select('a')
      .eq('a', a)
      .eq('b', b)
      .maybeSingle();
    if (already) return { ok: true, status: 'already_friends' };

    const { data: reverse } = await supabase
      .from('friend_requests')
      .select('from_user')
      .eq('from_user', target.id)
      .eq('to_user', uid)
      .maybeSingle();
    if (reverse) {
      await supabase.from('friendships').insert({ a, b });
      await supabase.from('friend_requests').delete().eq('from_user', target.id).eq('to_user', uid);
      await supabase.from('friend_requests').delete().eq('from_user', uid).eq('to_user', target.id);
      return { ok: true, status: 'accepted' };
    }
    await supabase.from('friend_requests').insert({ from_user: uid, to_user: target.id });
    return { ok: true, status: 'requested' };
  },

  async friendAccept(userId: string): Promise<{ ok: true }> {
    const uid = await currentUid();
    if (!uid) throw new Error('Não autenticado.');
    const [a, b] = pair(uid, userId);
    await supabase.from('friendships').insert({ a, b });
    await supabase.from('friend_requests').delete().eq('from_user', userId).eq('to_user', uid);
    await supabase.from('friend_requests').delete().eq('from_user', uid).eq('to_user', userId);
    return { ok: true };
  },

  async friendDecline(userId: string): Promise<{ ok: true }> {
    const uid = await currentUid();
    if (!uid) throw new Error('Não autenticado.');
    await supabase.from('friend_requests').delete().eq('from_user', userId).eq('to_user', uid);
    return { ok: true };
  },

  async friendRemove(userId: string): Promise<{ ok: true }> {
    const uid = await currentUid();
    if (!uid) throw new Error('Não autenticado.');
    const [a, b] = pair(uid, userId);
    await supabase.from('friendships').delete().eq('a', a).eq('b', b);
    return { ok: true };
  },
};

/** Chama a Edge Function `game` (autoridade do jogo). */
export async function invokeGame<T>(action: string, payload: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.functions.invoke('game', {
    body: { action, ...payload },
  });
  if (error) throw new Error(traduzir(error.message));
  if (!data?.ok) throw new Error(data?.error ?? 'Erro na ação.');
  return data.data as T;
}

function traduzir(msg: string): string {
  if (/already registered|already exists/i.test(msg)) return 'Esse usuário já existe.';
  if (/Invalid login/i.test(msg)) return 'Usuário ou senha incorretos.';
  if (/Password should be/i.test(msg)) return 'A senha precisa ter pelo menos 6 caracteres.';
  return msg;
}
