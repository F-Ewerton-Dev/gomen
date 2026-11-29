// Geometria do tabuleiro — ÚNICA fonte dos números mágicos (seção 4 do CLAUDE.md).
// Todo o resto do código usa estas constantes, nunca números soltos.
//
// ⚠️ Esses números vêm da memória do tabuleiro oficial. Antes de publicar,
// compare com uma foto do tabuleiro real e ajuste SÓ aqui.

export const SIDES = 4;
export const SIDE_LEN = 15;
export const TRACK_LEN = SIDES * SIDE_LEN; // 60
export const SAFE_LEN = 5;
export const PAWNS_PER_PLAYER = 4;

/** Casa base do lado k (0..3). */
export function base(side: number): number {
  return SIDE_LEN * side;
}

/** Casa onde o peão aparece ao sair do Start (cartas 1/2). */
export function startExit(side: number): number {
  return base(side) + 4;
}

/** Casa de entrada da zona segura da cor. */
export function safeEntrance(side: number): number {
  return base(side) + 2;
}

export interface SlideInfo {
  ownerSide: number;
  start: number; // ponta inicial (onde acionar)
  end: number; // ponta final
  path: number[]; // casas percorridas (inclui start e end)
}

/** Escorregador curto do lado k: base+1 .. base+4 (ponta inicial = base+1). */
export function shortSlide(side: number): SlideInfo {
  const start = base(side) + 1;
  const end = base(side) + 4;
  return { ownerSide: side, start, end, path: range(start, end) };
}

/** Escorregador longo do lado k: base+9 .. base+13 (ponta inicial = base+9). */
export function longSlide(side: number): SlideInfo {
  const start = base(side) + 9;
  const end = base(side) + 13;
  return { ownerSide: side, start, end, path: range(start, end) };
}

export function allSlides(): SlideInfo[] {
  const out: SlideInfo[] = [];
  for (let k = 0; k < SIDES; k++) {
    out.push(shortSlide(k), longSlide(k));
  }
  return out;
}

/** Se `pos` é a ponta inicial de um escorregador, devolve-o; senão null. */
export function slideAtTip(pos: number): SlideInfo | null {
  for (const s of allSlides()) {
    if (s.start === pos) return s;
  }
  return null;
}

function range(a: number, b: number): number[] {
  const out: number[] = [];
  for (let i = a; i <= b; i++) out.push(i);
  return out;
}
