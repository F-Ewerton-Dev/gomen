import {
  createGame,
  type CardValue,
  type GameState,
  type PawnState,
} from '../src/index.js';

export function newGame(seed = 1): GameState {
  return createGame({
    roomId: 'test',
    seats: [
      { color: 'red', side: 0 },
      { color: 'blue', side: 2 },
    ],
    seed,
  });
}

/** Devolve um estado com a carta `value` "comprada" e na fase de jogar. */
export function withDrawn(state: GameState, value: CardValue): GameState {
  const next = structuredClone(state);
  next.drawn = { id: `test-${value}`, value };
  next.phase = 'move';
  return next;
}

export function setPawn(state: GameState, seat: 0 | 1, pawnId: number, p: PawnState): void {
  state.players[seat].pawns[pawnId] = p;
}

/** Zera todos os peões para o Start, útil para montar cenários. */
export function clearPawns(state: GameState): void {
  for (const seat of [0, 1] as const) {
    for (let i = 0; i < 4; i++) state.players[seat].pawns[i] = { state: 'start' };
  }
}
