// Personagens/peões por lado (seção 8.2 do CLAUDE.md).

export interface PlayerTheme {
  img: string;
  color: string;
  side: number;
  name: string;
}

export const PLAYER_THEMES: Record<string, PlayerTheme> = {
  samurai: { img: '/assets/pawns/samurai.png', color: '#FF5A6E', side: 0, name: 'Samurai' },
  kitsune: { img: '/assets/pawns/kitsune.png', color: '#FFB35C', side: 1, name: 'Kitsune' },
  oni: { img: '/assets/pawns/oni.png', color: '#5CF08A', side: 2, name: 'Oni' },
  daruma: { img: '/assets/pawns/daruma.png', color: '#4DE0E8', side: 3, name: 'Daruma' },
};

/** Padrão: Samurai (lado 0) × Oni (lado 2). */
export const THEME_BY_SIDE: Record<number, PlayerTheme> = {
  0: PLAYER_THEMES.samurai!,
  1: PLAYER_THEMES.kitsune!,
  2: PLAYER_THEMES.oni!,
  3: PLAYER_THEMES.daruma!,
};

export function themeForSide(side: number): PlayerTheme {
  return THEME_BY_SIDE[side] ?? PLAYER_THEMES.samurai!;
}
