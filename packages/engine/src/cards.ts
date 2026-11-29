import type { Card, CardValue } from './types.js';
import { shuffle } from './rng.js';

/** Baralho de 45 cartas (seção 3 do CLAUDE.md). Não existem 6 e 9. */
export const CARD_COUNTS: Array<{ value: CardValue; qty: number }> = [
  { value: 1, qty: 5 },
  { value: 2, qty: 4 },
  { value: 3, qty: 4 },
  { value: 4, qty: 4 },
  { value: 5, qty: 4 },
  { value: 7, qty: 4 },
  { value: 8, qty: 4 },
  { value: 10, qty: 4 },
  { value: 11, qty: 4 },
  { value: 12, qty: 4 },
  { value: 'sorry', qty: 4 },
];

export const DECK_SIZE = CARD_COUNTS.reduce((n, c) => n + c.qty, 0); // 45

/** Constrói o baralho ordenado (ids únicos e estáveis). */
export function buildDeck(): Card[] {
  const deck: Card[] = [];
  for (const { value, qty } of CARD_COUNTS) {
    for (let i = 0; i < qty; i++) {
      deck.push({ id: `${value}-${i}`, value });
    }
  }
  return deck;
}

/** Constrói e embaralha o baralho de forma determinística. */
export function buildShuffledDeck(seed: number): { deck: Card[]; state: number } {
  const { items, state } = shuffle(buildDeck(), seed);
  return { deck: items, state };
}

export function cardLabel(value: CardValue): string {
  return value === 'sorry' ? 'Sorry!' : String(value);
}
