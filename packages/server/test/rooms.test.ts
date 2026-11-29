import { describe, it, expect, beforeEach } from 'vitest';
import {
  addFriendship,
  areFriends,
  createUser,
  initDb,
  listFriends,
} from '../src/db.js';
import {
  createRoom,
  joinRoom,
  loadState,
  pickCharacter,
  seatOfUser,
  startGame,
} from '../src/rooms.js';

function user(name: string): string {
  return createUser(name, 'hash').id;
}

describe('Salas multiplayer (2–4)', () => {
  beforeEach(() => {
    initDb(':memory:');
  });

  it('cria sala para 3, entra e escolhe personagem em ordem, e inicia', () => {
    const u1 = user('ana');
    const u2 = user('bia');
    const u3 = user('caio');

    const room = createRoom(u1, 'trio', 3);
    expect(room.capacity).toBe(3);

    expect(joinRoom(u2, room.code).ok).toBe(true);
    expect(joinRoom(u3, room.code).ok).toBe(true);

    // bia (índice 1) não pode escolher antes de ana (índice 0).
    expect(pickCharacter(u2, room.id, 'oni').ok).toBe(false);

    expect(pickCharacter(u1, room.id, 'samurai').ok).toBe(true);
    expect(pickCharacter(u2, room.id, 'oni').ok).toBe(true);
    // personagem repetido é rejeitado
    expect(pickCharacter(u3, room.id, 'oni').ok).toBe(false);
    expect(pickCharacter(u3, room.id, 'daruma').ok).toBe(true);

    const res = startGame(u1, room.id, 42);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const state = loadState(res.data)!;
    expect(state.players.length).toBe(3);
    expect(state.players.map((p) => p.side).sort()).toEqual([0, 2, 3]);
  });

  it('não inicia enquanto faltam jogadores', () => {
    const u1 = user('solo');
    const room = createRoom(u1, 'x', 2);
    expect(startGame(u1, room.id).ok).toBe(false);
  });

  it('não deixa entrar em sala cheia', () => {
    const u1 = user('a');
    const u2 = user('b');
    const u3 = user('c');
    const room = createRoom(u1, 'duo', 2);
    expect(joinRoom(u2, room.code).ok).toBe(true);
    expect(joinRoom(u3, room.code).ok).toBe(false);
    expect(seatOfUser(room, u1)).toBe(0);
  });
});

describe('Amizades', () => {
  beforeEach(() => {
    initDb(':memory:');
  });

  it('adiciona e lista amigos', () => {
    const a = user('x');
    const b = user('y');
    addFriendship(a, b);
    expect(areFriends(a, b)).toBe(true);
    expect(listFriends(a).map((u) => u.username)).toEqual(['y']);
  });
});
