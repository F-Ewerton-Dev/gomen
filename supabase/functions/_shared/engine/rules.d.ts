import type { CreateGameOptions, GameState, LegalMove, Move, PawnState, ResolveResult } from './types.js';
export declare function createGame(opts: CreateGameOptions): GameState;
/** Avança `steps` para a frente; null se passar do Home ou peão imóvel. */
export declare function advanceForward(p: PawnState, side: number, steps: number): PawnState | null;
/** Recua `steps` no circuito (só peões em track). */
export declare function advanceBackward(p: PawnState, steps: number): PawnState | null;
export declare function resolveMove(state: GameState, move: Move): ResolveResult;
export declare function getLegalMoves(state: GameState, seat?: number): LegalMove[];
export declare function drawCard(state: GameState): GameState;
export declare function hasWon(state: GameState, seat: number): boolean;
/**
 * Pula a vez do jogador atual (usado quando ele está ausente/desconectado).
 * Descarta a carta comprada, se houver, e passa para o próximo.
 */
export declare function skipTurn(state: GameState): GameState;
/** Deve passar a vez? (Nenhuma jogada legal com a carta comprada.) */
export declare function mustPass(state: GameState): boolean;
export declare function applyMove(state: GameState, move: Move): ResolveResult;
export interface ClientGameState extends Omit<GameState, 'deck' | 'rngState'> {
    deckCount: number;
    discardCount: number;
}
export declare function toClientState(state: GameState): ClientGameState;
//# sourceMappingURL=rules.d.ts.map