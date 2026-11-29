// Geometria visual do tabuleiro: mapeia as constantes do engine para uma
// grade 16×16 (seção 4 do CLAUDE.md). Nenhum número mágico de regra aqui —
// tudo vem de @gomen/engine.
import {
  SAFE_LEN,
  SIDE_LEN,
  TRACK_LEN,
  base,
  longSlide,
  safeEntrance,
  shortSlide,
  startExit,
  type PawnState,
} from '@gomen/engine';

export const GRID = 16;

export interface Cell {
  col: number;
  row: number;
  cx: number; // centro em unidades de grade
  cy: number;
}

function cell(col: number, row: number): Cell {
  return { col, row, cx: col + 0.5, cy: row + 0.5 };
}

/** Casa do circuito (0..59) → célula no perímetro da grade 16×16 (sentido horário). */
export function trackCell(t: number): Cell {
  const p = ((t % TRACK_LEN) + TRACK_LEN) % TRACK_LEN;
  if (p <= 15) return cell(p, 0); // topo: esquerda→direita
  if (p <= 29) return cell(15, p - 15); // direita: cima→baixo
  if (p <= 45) return cell(15 - (p - 30), 15); // base: direita→esquerda
  return cell(0, 15 - (p - 45)); // esquerda: baixo→cima
}

/** Normal "para dentro" de cada lado. */
const INWARD: Record<number, { dx: number; dy: number }> = {
  0: { dx: 0, dy: 1 }, // topo → desce
  1: { dx: -1, dy: 0 }, // direita → esquerda
  2: { dx: 0, dy: -1 }, // base → sobe
  3: { dx: 1, dy: 0 }, // esquerda → direita
};

/** Casas da zona segura (safe 0..4) de um lado. */
export function safeCells(side: number): Cell[] {
  const ec = trackCell(safeEntrance(side));
  const n = INWARD[side] ?? INWARD[0]!;
  const out: Cell[] = [];
  for (let i = 0; i < SAFE_LEN; i++) {
    out.push(cell(ec.col + n.dx * (i + 1), ec.row + n.dy * (i + 1)));
  }
  return out;
}

/** Célula do Home de um lado (logo após a última casa segura). */
export function homeCell(side: number): Cell {
  const ec = trackCell(safeEntrance(side));
  const n = INWARD[side] ?? INWARD[0]!;
  return cell(ec.col + n.dx * (SAFE_LEN + 1), ec.row + n.dy * (SAFE_LEN + 1));
}

/** Direção "lateral" (ao longo da borda) para posicionar o Start ao lado do Home. */
const LATERAL: Record<number, { dx: number; dy: number }> = {
  0: { dx: 1, dy: 0 }, // topo: Start à direita do Home
  1: { dx: 0, dy: 1 }, // direita: Start abaixo do Home
  2: { dx: -1, dy: 0 }, // base: Start à esquerda do Home
  3: { dx: 0, dy: -1 }, // esquerda: Start acima do Home
};

function cellAt(cx: number, cy: number): Cell {
  return { col: cx - 0.5, row: cy - 0.5, cx, cy };
}

/**
 * Grupo de Start (2×2) posicionado AO LADO do círculo de Home da mesma cor,
 * para cada jogador ter sua base (Start) e chegada (Home) juntas.
 */
export function startCells(side: number): Cell[] {
  const h = homeCell(side);
  const lat = LATERAL[side] ?? LATERAL[0]!;
  const scx = h.cx + lat.dx * 1.9;
  const scy = h.cy + lat.dy * 1.9;
  const s = 0.55;
  return [
    cellAt(scx - s, scy - s),
    cellAt(scx + s, scy - s),
    cellAt(scx - s, scy + s),
    cellAt(scx + s, scy + s),
  ];
}

export interface SlideView {
  side: number;
  cells: Cell[]; // do início ao fim
  start: Cell;
  end: Cell;
}

export function slideViews(side: number): SlideView[] {
  return [shortSlide(side), longSlide(side)].map((s) => {
    const cells: Cell[] = [];
    for (let p = s.start; p <= s.end; p++) cells.push(trackCell(p));
    return { side, cells, start: trackCell(s.start), end: trackCell(s.end) };
  });
}

export function startExitCell(side: number): Cell {
  return trackCell(startExit(side));
}

/** Se `pos` é a casa FINAL de um escorregador, devolve a célula da ponta inicial. */
export function slideStartTipFromEnd(pos: number): Cell | null {
  const side = Math.floor(pos / SIDE_LEN);
  const offset = pos - side * SIDE_LEN;
  if (offset === 4) return trackCell(side * SIDE_LEN + 1); // escorregador curto (1..4)
  if (offset === 13) return trackCell(side * SIDE_LEN + 9); // escorregador longo (9..13)
  return null;
}

export function safeEntranceCell(side: number): Cell {
  return trackCell(safeEntrance(side));
}

export function baseOf(side: number): number {
  return base(side);
}

/** Posição (centro) de um peão, dado o lado, id e estado. */
export function pawnCenter(side: number, pawnId: number, state: PawnState): Cell {
  switch (state.state) {
    case 'start':
      return startCells(side)[pawnId] ?? startCells(side)[0]!;
    case 'track':
      return trackCell(state.pos);
    case 'safe':
      return safeCells(side)[state.index] ?? safeCells(side)[0]!;
    case 'home': {
      // Empilha os peões no Home com um leve deslocamento.
      const h = homeCell(side);
      const dx = (pawnId % 2) * 0.42 - 0.21;
      const dy = Math.floor(pawnId / 2) * 0.42 - 0.21;
      return { ...h, cx: h.cx + dx, cy: h.cy + dy };
    }
  }
}
