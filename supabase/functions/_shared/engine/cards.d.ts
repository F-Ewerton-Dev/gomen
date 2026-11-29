import type { Card, CardValue } from './types.js';
/** Baralho de 45 cartas (seção 3 do CLAUDE.md). Não existem 6 e 9. */
export declare const CARD_COUNTS: Array<{
    value: CardValue;
    qty: number;
}>;
export declare const DECK_SIZE: number;
/** Constrói o baralho ordenado (ids únicos e estáveis). */
export declare function buildDeck(): Card[];
/** Constrói e embaralha o baralho de forma determinística. */
export declare function buildShuffledDeck(seed: number): {
    deck: Card[];
    state: number;
};
export declare function cardLabel(value: CardValue): string;
//# sourceMappingURL=cards.d.ts.map