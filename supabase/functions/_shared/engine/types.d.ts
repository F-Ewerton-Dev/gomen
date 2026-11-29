export type Color = string;
/** Valores possíveis das cartas. Não existem 6 e 9. */
export type CardValue = 1 | 2 | 3 | 4 | 5 | 7 | 8 | 10 | 11 | 12 | 'sorry';
export interface Card {
    /** Identificador único da carta no baralho (para animações/chaves no cliente). */
    id: string;
    value: CardValue;
}
/** Estado de um peão. Veja seção 4 do CLAUDE.md. */
export type PawnState = {
    state: 'start';
} | {
    state: 'track';
    pos: number;
} | {
    state: 'safe';
    index: number;
} | {
    state: 'home';
};
export interface PlayerSeat {
    color: Color;
    /** Lado do tabuleiro (0..3). Define saída do Start e entrada da zona segura. */
    side: number;
    userId: string | null;
    /** 4 peões por jogador. */
    pawns: PawnState[];
}
export interface PawnRef {
    seat: number;
    pawnId: number;
}
export type GamePhase = 'waiting' | 'draw' | 'move' | 'finished';
export interface GameState {
    roomId: string;
    players: PlayerSeat[];
    deck: Card[];
    discard: Card[];
    current: number;
    /** Carta comprada no turno atual (null antes de comprar). */
    drawn: Card | null;
    /** Após jogar uma carta 2 com sucesso, o jogador compra de novo. */
    pendingExtraDraw: boolean;
    phase: GamePhase;
    winner: number | null;
    /** Efeito do último lance aplicado (para animações no cliente). */
    lastEffect?: MoveEffect | null;
    /** Histórico legível das jogadas. */
    log: string[];
    /** Estado do PRNG determinístico (para embaralhamento reproduzível). */
    rngState: number;
}
/** Uma jogada que o jogador pode submeter. */
export type Move = {
    type: 'leaveStart';
    pawnId: number;
} | {
    type: 'forward';
    pawnId: number;
    steps: number;
} | {
    type: 'backward';
    pawnId: number;
    steps: number;
} | {
    type: 'split7';
    parts: Array<{
        pawnId: number;
        steps: number;
    }>;
} | {
    type: 'swap11';
    pawnId: number;
    target: PawnRef;
} | {
    type: 'sorry';
    pawnId: number;
    target: PawnRef;
} | {
    type: 'pass';
};
export interface MovedPawn {
    ref: PawnRef;
    from: PawnState;
    to: PawnState;
    /** Este peão deslizou num escorregador (para animar). */
    slid?: boolean;
}
export interface MoveEffect {
    /** Peões que se moveram e para onde foram (posição final, após escorregador). */
    moved: MovedPawn[];
    /** Peões enviados de volta ao Start (bump). */
    bumped: PawnRef[];
    /** Se algum escorregador foi acionado. */
    slid: boolean;
    /** Descrição legível da jogada (para o log). */
    description: string;
}
export interface LegalMove {
    move: Move;
    effect: MoveEffect;
}
export type ResolveResult = {
    ok: true;
    state: GameState;
    effect: MoveEffect;
} | {
    ok: false;
    reason: string;
};
export interface SeatConfig {
    color: Color;
    side: number;
    userId?: string | null;
}
export interface CreateGameOptions {
    roomId: string;
    seats: SeatConfig[];
    seed?: number;
}
//# sourceMappingURL=types.d.ts.map