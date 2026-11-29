import { describe, it, expect } from 'vitest';
import { applyMove, createGame, resolveMove, skipTurn, type GameState } from '../src/index.js';

function game4(): GameState {
  return createGame({
    roomId: 't4',
    seats: [
      { color: 'samurai', side: 0 },
      { color: 'kitsune', side: 1 },
      { color: 'oni', side: 2 },
      { color: 'daruma', side: 3 },
    ],
    seed: 7,
  });
}

describe('Multijogador (2–4 jogadores)', () => {
  it('4 jogadores: a vez gira 0 → 1 → 2 → 3 → 0', () => {
    let g = game4();
    // Posições afastadas e fora de pontas de escorregador (evita slides/bumps).
    for (let i = 0; i < 4; i++) g.players[i]!.pawns[0] = { state: 'track', pos: 5 + i * 10 };
    for (let expected = 1; expected <= 4; expected++) {
      const seat = g.current;
      const moved = { ...structuredClone(g), drawn: { id: 'c', value: 3 as const }, phase: 'move' as const };
      const res = applyMove(moved, { type: 'forward', pawnId: 0, steps: 3 });
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      g = res.state;
      expect(g.current).toBe(expected % 4);
      expect(seat).toBe((expected - 1) % 4);
    }
  });

  it('Sorry! pode atingir um adversário não adjacente (seat 2)', () => {
    const g = game4();
    const s = { ...structuredClone(g), drawn: { id: 'c', value: 'sorry' as const }, phase: 'move' as const };
    s.players[2]!.pawns[0] = { state: 'track', pos: 50 };
    const res = resolveMove(s, { type: 'sorry', pawnId: 0, target: { seat: 2, pawnId: 0 } });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.state.players[0]!.pawns[0]).toEqual({ state: 'track', pos: 50 });
    expect(res.state.players[2]!.pawns[0]).toEqual({ state: 'start' });
  });

  it('pular a vez (AFK) avança para o próximo e descarta a carta comprada', () => {
    const g = game4();
    const s = { ...structuredClone(g), drawn: { id: 'c', value: 5 as const }, phase: 'move' as const };
    const before = s.discard.length;
    const out = skipTurn(s);
    expect(out.current).toBe(1);
    expect(out.phase).toBe('draw');
    expect(out.drawn).toBeNull();
    expect(out.discard.length).toBe(before + 1);
  });

  it('3 jogadores: vitória do seat 1 é registrada', () => {
    const g = createGame({
      roomId: 't3',
      seats: [
        { color: 'samurai', side: 0 },
        { color: 'oni', side: 2 },
        { color: 'daruma', side: 3 },
      ],
      seed: 3,
    });
    const s = { ...structuredClone(g), drawn: { id: 'c', value: 2 as const }, phase: 'move' as const, current: 1 };
    for (let i = 0; i < 3; i++) s.players[1]!.pawns[i] = { state: 'home' };
    s.players[1]!.pawns[3] = { state: 'safe', index: 3 };
    const res = applyMove(s, { type: 'forward', pawnId: 3, steps: 2 });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.state.phase).toBe('finished');
    expect(res.state.winner).toBe(1);
  });
});
