// Tipos compartilhados do motor de regras do Gomen.

// Identificador de cor/personagem do jogador (ex.: 'samurai', 'oni', 'red'...).
export type Color = string;

/** Valores possíveis das cartas. Não existem 6 e 9. */
export type CardValue = 1 | 2 | 3 | 4 | 5 | 7 | 8 | 10 | 11 | 12 | 'sorry';

export interface Card {
  /** Identificador único da carta no baralho (para animações/chaves no cliente). */
  id: string;
  value: CardValue;
}

/** Estado de um peão. Veja seção 4 do CLAUDE.md. */
export type PawnState =
  | { state: 'start' }
  | { state: 'track'; pos: number } // 0..59
  | { state: 'safe'; index: number } // 0..4
  | { state: 'home' };

export interface PlayerSeat {
  color: Color;
  /** Lado do tabuleiro (0..3). Define saída do Start e entrada da zona segura. */
  side: number;
  userId: string | null;
  /** 4 peões por jogador. */
  pawns: PawnState[];
}

export interface PawnRef {
  seat: number; // 0..N-1
  pawnId: number; // 0..3
}

export type GamePhase = 'waiting' | 'draw' | 'move' | 'finished';

export interface GameState {
  roomId: string;
  players: PlayerSeat[]; // 2..4 jogadores
  deck: Card[];
  discard: Card[];
  current: number; // 0..N-1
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
export type Move =
  | { type: 'leaveStart'; pawnId: number } // carta 1/2: peão do Start para a saída
  | { type: 'forward'; pawnId: number; steps: number }
  | { type: 'backward'; pawnId: number; steps: number } // carta 4 (4) ou 10 (1)
  | { type: 'split7'; parts: Array<{ pawnId: number; steps: number }> } // soma = 7
  | { type: 'swap11'; pawnId: number; target: PawnRef } // troca com peão adversário
  | { type: 'sorry'; pawnId: number; target: PawnRef } // peão do Start substitui adversário
  | { type: 'pass' };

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

export type ResolveResult =
  | { ok: true; state: GameState; effect: MoveEffect }
  | { ok: false; reason: string };

export interface SeatConfig {
  color: Color;
  side: number;
  userId?: string | null;
}

export interface CreateGameOptions {
  roomId: string;
  seats: SeatConfig[]; // 2..4
  seed?: number;
}
