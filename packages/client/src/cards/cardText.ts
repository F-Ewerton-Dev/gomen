import type { CardValue } from '@gomen/engine';

export interface CardText {
  label: string; // rótulo central (número ou "GOMEN!")
  effect: string; // texto de efeito em português
}

// Textos conforme a tabela da seção 3 do CLAUDE.md.
export const CARD_TEXT: Record<string, CardText> = {
  '1': { label: '1', effect: 'Saia do Start ou ande 1' },
  '2': { label: '2', effect: 'Saia do Start ou ande 2 — e compre de novo' },
  '3': { label: '3', effect: 'Ande 3' },
  '4': { label: '4', effect: 'Ande 4 para trás' },
  '5': { label: '5', effect: 'Ande 5' },
  '7': { label: '7', effect: 'Ande 7 ou divida entre dois peões' },
  '8': { label: '8', effect: 'Ande 8' },
  '10': { label: '10', effect: 'Ande 10 ou 1 para trás' },
  '11': { label: '11', effect: 'Ande 11 ou troque com um adversário' },
  '12': { label: '12', effect: 'Ande 12' },
  sorry: { label: 'GOMEN!', effect: 'Troque um peão do Start por um adversário no circuito' },
};

export function cardTextFor(value: CardValue): CardText {
  return CARD_TEXT[String(value)] ?? { label: String(value), effect: '' };
}

/**
 * Camada 1 (arte, sem texto): usa cards/art/<valor>.png se existir, senão o
 * fundo único cards/bg/front.png. Como só temos o fundo único, retorna ele.
 */
const THEME = 'default';
const hasPerCardArt = false;

export function artFor(value: CardValue): string {
  const base = THEME === 'default' ? '/assets' : `/assets/themes/${THEME}`;
  if (hasPerCardArt) return `${base}/cards/art/${value}.png`;
  return `${base}/cards/bg/front.png`;
}

export function cardBack(): string {
  return '/assets/cards/bg/front.png';
}
