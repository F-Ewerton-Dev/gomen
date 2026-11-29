import { motion } from 'framer-motion';
import type { ClientGameState, Move, PawnState } from '@gomen/engine';
import {
  GRID,
  type Cell,
  homeCell,
  pawnCenter,
  safeCells,
  slideStartTipFromEnd,
  slideViews,
  startCells,
  startExitCell,
  trackCell,
} from '../board/geometry.js';
import { themeForSide } from '../theme/players.js';

export interface Destination {
  cell: Cell;
  move: Move;
  key: string;
}

interface BoardProps {
  game: ClientGameState;
  mySeat: number | null;
  movableOwnPawns: Set<number>;
  selectedPawn: number | null;
  destinations: Destination[];
  onSelectPawn: (pawnId: number | null) => void;
  onPickMove: (move: Move) => void;
}

const CELL = 0.86;
const RX = 0.2;

function RoundedCell({
  cell,
  fill,
  stroke,
  opacity = 1,
  strokeWidth = 0.04,
}: {
  cell: Cell;
  fill: string;
  stroke?: string;
  opacity?: number;
  strokeWidth?: number;
}) {
  return (
    <rect
      x={cell.cx - CELL / 2}
      y={cell.cy - CELL / 2}
      width={CELL}
      height={CELL}
      rx={RX}
      ry={RX}
      fill={fill}
      stroke={stroke ?? 'none'}
      strokeWidth={strokeWidth}
      opacity={opacity}
    />
  );
}

export function Board({
  game,
  mySeat,
  movableOwnPawns,
  selectedPawn,
  destinations,
  onSelectPawn,
  onPickMove,
}: BoardProps) {
  const playerSides = game.players.map((p) => p.side);

  return (
    <div className="board">
      <svg viewBox={`0 0 ${GRID} ${GRID}`} className="board-svg">
        {/* Casas do circuito */}
        {Array.from({ length: 60 }, (_, t) => {
          const c = trackCell(t);
          return (
            <RoundedCell key={`trk-${t}`} cell={c} fill="rgba(254,230,201,0.82)" stroke="rgba(120,0,0,0.18)" />
          );
        })}

        {/* Escorregadores (todos os 4 lados) */}
        {[0, 1, 2, 3].flatMap((side) =>
          slideViews(side).map((sv, i) => {
            const color = themeForSide(side).color;
            return (
              <g key={`slide-${side}-${i}`} opacity={0.9}>
                {sv.cells.map((c, j) => (
                  <RoundedCell key={j} cell={c} fill={color} opacity={0.32} />
                ))}
                {/* linha ligando início ao fim */}
                <line
                  x1={sv.start.cx}
                  y1={sv.start.cy}
                  x2={sv.end.cx}
                  y2={sv.end.cy}
                  stroke={color}
                  strokeWidth={0.12}
                  strokeLinecap="round"
                  opacity={0.7}
                />
                <circle cx={sv.start.cx} cy={sv.start.cy} r={0.22} fill={color} />
              </g>
            );
          }),
        )}

        {/* Zonas Start / Safe / Home dos dois jogadores */}
        {playerSides.map((side) => {
          const color = themeForSide(side).color;
          const home = homeCell(side);
          return (
            <g key={`zone-${side}`}>
              {/* Start: fundo arredondado atrás dos 4 slots */}
              {startCells(side).map((c, i) => (
                <RoundedCell key={`st-${i}`} cell={c} fill={color} opacity={0.25} stroke={color} strokeWidth={0.03} />
              ))}
              {/* Safe */}
              {safeCells(side).map((c, i) => (
                <RoundedCell key={`sf-${i}`} cell={c} fill={color} opacity={0.42} stroke={color} strokeWidth={0.03} />
              ))}
              {/* Home */}
              <circle cx={home.cx} cy={home.cy} r={0.78} fill={color} opacity={0.55} stroke="#fff" strokeWidth={0.06} />
              {/* seta indicando a saída do Start */}
              <circle
                cx={startExitCell(side).cx}
                cy={startExitCell(side).cy}
                r={0.16}
                fill="#fff"
                opacity={0.8}
              />
            </g>
          );
        })}

        {/* Destinos legais destacados */}
        {destinations.map((d) => (
          <g key={d.key} style={{ cursor: 'pointer' }} onClick={() => onPickMove(d.move)}>
            <motion.circle
              cx={d.cell.cx}
              cy={d.cell.cy}
              r={0.5}
              fill="none"
              stroke="var(--dourado)"
              strokeWidth={0.12}
              initial={{ opacity: 0.4 }}
              animate={{ opacity: [0.4, 1, 0.4], scale: [0.9, 1.05, 0.9] }}
              transition={{ repeat: Infinity, duration: 1.1 }}
              style={{ transformOrigin: `${d.cell.cx}px ${d.cell.cy}px` }}
            />
            <rect
              x={d.cell.cx - CELL / 2}
              y={d.cell.cy - CELL / 2}
              width={CELL}
              height={CELL}
              fill="transparent"
            />
          </g>
        ))}
      </svg>

      {/* Camada de peões (HTML sobre o SVG) */}
      <div className="pawn-layer">
        {game.players.flatMap((seat, seatIdx) =>
          seat.pawns.map((pawn: PawnState, pawnId) => {
            const c = pawnCenter(seat.side, pawnId, pawn);
            const theme = themeForSide(seat.side);
            const isMine = seatIdx === mySeat;
            const movable = isMine && movableOwnPawns.has(pawnId);
            const selected = isMine && selectedPawn === pawnId;
            const leftPct = (c.cx / GRID) * 100;
            const topPct = (c.cy / GRID) * 100;

            // Animação de deslizar: se este peão deslizou neste lance, passa pela
            // ponta do escorregador antes de chegar ao fim.
            const slid =
              pawn.state === 'track' &&
              (game.lastEffect?.moved ?? []).some(
                (m) => m.ref.seat === seatIdx && m.ref.pawnId === pawnId && m.slid,
              );
            const tip = slid && pawn.state === 'track' ? slideStartTipFromEnd(pawn.pos) : null;
            const animate = tip
              ? {
                  left: [null, `${(tip.cx / GRID) * 100}%`, `${leftPct}%`],
                  top: [null, `${(tip.cy / GRID) * 100}%`, `${topPct}%`],
                }
              : { left: `${leftPct}%`, top: `${topPct}%` };
            const transition = tip
              ? { duration: 0.6, times: [0, 0.5, 1], ease: 'easeInOut' as const }
              : { type: 'spring' as const, stiffness: 260, damping: 26 };

            return (
              <motion.div
                key={`${seatIdx}-${pawnId}`}
                className={`pawn${movable ? ' movable' : ''}${selected ? ' selected' : ''}${tip ? ' sliding' : ''}`}
                animate={animate as never}
                transition={transition}
                onClick={() => movable && onSelectPawn(selected ? null : pawnId)}
                style={{ zIndex: pawn.state === 'home' ? 5 : 10 }}
              >
                <img src={theme.img} alt={theme.name} draggable={false} />
                <span className="pawn-num" style={{ background: theme.color }}>
                  {pawnId + 1}
                </span>
              </motion.div>
            );
          }),
        )}
      </div>
    </div>
  );
}
