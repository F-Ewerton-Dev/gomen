import { useEffect, useMemo, useState } from 'react';
import type { LegalMove, Move, PawnRef } from '@gomen/engine';
import { useStore } from '../store/useStore.js';
import { Board, type Destination } from '../components/Board.js';
import { Card } from '../components/Card.js';
import { Deck } from '../components/Deck.js';
import { GameLog } from '../components/GameLog.js';
import { VictoryScreen } from '../components/VictoryScreen.js';
import { pawnCenter } from '../board/geometry.js';
import { themeForSide } from '../theme/players.js';
import { prettify } from '../lib/names.js';

/** Remove jogadas com a mesma descrição (ex.: 4 peões idênticos saindo do Start). */
function dedupeMoves(moves: LegalMove[]): LegalMove[] {
  const seen = new Set<string>();
  const out: LegalMove[] = [];
  for (const lm of moves) {
    if (seen.has(lm.effect.description)) continue;
    seen.add(lm.effect.description);
    out.push(lm);
  }
  return out;
}

function ownPrimaries(m: Move): number[] {
  switch (m.type) {
    case 'leaveStart':
    case 'forward':
    case 'backward':
    case 'swap11':
    case 'sorry':
      return [m.pawnId];
    case 'split7':
      return m.parts.map((p) => p.pawnId);
    default:
      return [];
  }
}

export function Room() {
  const user = useStore((s) => s.user);
  const room = useStore((s) => s.room);
  const game = useStore((s) => s.game);
  const legalMoves = useStore((s) => s.legalMoves);
  const startGame = useStore((s) => s.startGame);
  const draw = useStore((s) => s.draw);
  const move = useStore((s) => s.move);
  const leaveRoom = useStore((s) => s.leaveRoom);
  const showToast = useStore((s) => s.showToast);

  const [selectedPawn, setSelectedPawn] = useState<number | null>(null);

  const mySeat: 0 | 1 | null = useMemo(() => {
    if (!room || !user) return null;
    const seat = room.seats.find((s) => s.userId === user.id);
    return seat ? seat.seat : null;
  }, [room, user]);

  // Reseta seleção quando o estado muda.
  useEffect(() => {
    setSelectedPawn(null);
  }, [game?.current, game?.phase, game?.drawn?.id]);

  const isMyTurn = game != null && mySeat != null && game.current === mySeat && game.phase !== 'finished';

  const movableOwnPawns = useMemo(() => {
    const set = new Set<number>();
    if (!isMyTurn) return set;
    for (const lm of legalMoves) for (const id of ownPrimaries(lm.move)) set.add(id);
    return set;
  }, [legalMoves, isMyTurn]);

  const destinations: Destination[] = useMemo(() => {
    if (!game || mySeat == null || selectedPawn == null) return [];
    const side = game.players[mySeat].side;
    const out: Destination[] = [];
    legalMoves.forEach((lm: LegalMove, idx) => {
      if (lm.move.type === 'split7') return; // dividir 7 vai pela lista
      const primaries = ownPrimaries(lm.move);
      if (primaries.length !== 1 || primaries[0] !== selectedPawn) return;
      const ref: PawnRef = { seat: mySeat, pawnId: selectedPawn };
      const moved = lm.effect.moved.find((m) => m.ref.seat === ref.seat && m.ref.pawnId === ref.pawnId);
      if (!moved) return;
      const c = pawnCenter(side, selectedPawn, moved.to);
      out.push({ cell: c, move: lm.move, key: `dest-${idx}` });
    });
    return out;
  }, [game, legalMoves, mySeat, selectedPawn]);

  function applyMove(m: Move) {
    setSelectedPawn(null);
    move(m).catch((e) => showToast((e as Error).message));
  }

  if (!room) return null;

  // Sala de espera (partida não começou).
  if (!game) {
    const occupied = room.seats.filter((s) => s.userId).length;
    return (
      <div className="center-screen">
        <div className="panel" style={{ width: 'min(480px, 94vw)' }}>
          <div className="row">
            <h2 style={{ margin: 0 }}>{room.name}</h2>
            <div className="spacer" />
            <span className="room-code">{room.code}</span>
          </div>
          <p className="muted">Compartilhe o código acima com o outro jogador.</p>
          <div className="stack" style={{ margin: '16px 0' }}>
            {room.seats.map((s) => {
              const theme = themeForSide(s.color === 'red' ? 0 : s.color === 'blue' ? 2 : s.seat === 0 ? 0 : 2);
              return (
                <div key={s.seat} className="seat-row">
                  <img src={theme.img} alt="" className="seat-avatar" />
                  <div>
                    <strong>{s.username ?? 'Aguardando…'}</strong>
                    <div className="muted">
                      {theme.name} {s.connected ? '· online' : s.userId ? '· offline' : ''}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="row">
            <button
              className="btn"
              disabled={occupied < 2}
              onClick={() => startGame().catch((e) => showToast((e as Error).message))}
            >
              {occupied < 2 ? 'Esperando o 2º jogador…' : 'Começar partida'}
            </button>
            <div className="spacer" />
            <button className="btn ghost" onClick={() => leaveRoom()}>
              Sair
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Partida em andamento.
  const topDiscard = game.discard.length ? game.discard[game.discard.length - 1]!.value : null;
  const currentSide = game.players[game.current].side;
  const currentTheme = themeForSide(currentSide);

  return (
    <div className="room-layout">
      <div className="board-wrap">
        <Board
          game={game}
          mySeat={mySeat}
          movableOwnPawns={movableOwnPawns}
          selectedPawn={selectedPawn}
          destinations={destinations}
          onSelectPawn={setSelectedPawn}
          onPickMove={applyMove}
        />
      </div>

      <div className="hud panel">
        <div className="row">
          <img src="/assets/ui/logo.png" alt="Gomen" style={{ width: 96 }} />
          <div className="spacer" />
          <button className="btn ghost" onClick={() => leaveRoom()}>
            Sair
          </button>
        </div>

        {/* Jogadores */}
        <div className="players-strip">
          {game.players.map((p, i) => {
            const theme = themeForSide(p.side);
            const seatInfo = room.seats.find((s) => s.seat === i);
            const atHome = p.pawns.filter((pw) => pw.state === 'home').length;
            return (
              <div key={i} className={`player-badge${game.current === i ? ' active' : ''}`} style={{ borderColor: theme.color }}>
                <img src={theme.img} alt={theme.name} />
                <div>
                  <strong>{seatInfo?.username ?? theme.name}</strong>
                  <div className="muted">
                    🏠 {atHome}/4 {seatInfo && !seatInfo.connected ? '· offline' : ''}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Turno / carta */}
        <div className="turn-box">
          {game.phase === 'finished' ? (
            <p className="turn-text">Partida encerrada.</p>
          ) : isMyTurn ? (
            <p className="turn-text">É a sua vez!</p>
          ) : (
            <p className="turn-text">
              Vez de {currentTheme.name}…
            </p>
          )}

          <div className="current-card">
            <Card value={game.drawn?.value ?? null} faceUp={game.drawn != null} width={120} />
          </div>

          {isMyTurn && game.phase === 'draw' && (
            <button className="btn" onClick={() => draw().catch((e) => showToast((e as Error).message))}>
              Comprar carta
            </button>
          )}

          {isMyTurn && game.phase === 'move' && legalMoves.length === 0 && (
            <button className="btn secondary" onClick={() => applyMove({ type: 'pass' })}>
              Sem jogada — passar a vez
            </button>
          )}

          {isMyTurn && game.phase === 'move' && legalMoves.length > 0 && (
            <div className="moves-list">
              <p className="muted">Clique num peão brilhante ou escolha abaixo:</p>
              {dedupeMoves(legalMoves).map((lm, i) => (
                <button key={i} className="btn secondary move-btn" onClick={() => applyMove(lm.move)}>
                  {prettify(lm.effect.description)}
                </button>
              ))}
            </div>
          )}
        </div>

        <Deck deckCount={game.deckCount} discardCount={game.discardCount} topDiscard={topDiscard} />

        <GameLog log={game.log} />
      </div>

      {game.phase === 'finished' && game.winner != null && (
        <VictoryScreen
          winnerSide={game.players[game.winner].side}
          winnerName={room.seats.find((s) => s.seat === game.winner)?.username ?? themeForSide(game.players[game.winner].side).name}
          youWon={game.winner === mySeat}
          onLeave={() => leaveRoom()}
        />
      )}
    </div>
  );
}
