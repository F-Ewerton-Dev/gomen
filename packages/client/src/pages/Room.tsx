import { useEffect, useMemo, useState } from 'react';
import type { LegalMove, Move, PawnRef } from '@gomen/engine';
import { useStore } from '../store/useStore.js';
import { Board, type Destination } from '../components/Board.js';
import { Card } from '../components/Card.js';
import { Deck } from '../components/Deck.js';
import { GameLog } from '../components/GameLog.js';
import { VictoryScreen } from '../components/VictoryScreen.js';
import { pawnCenter } from '../board/geometry.js';
import { PLAYER_THEMES, themeForSide } from '../theme/players.js';
import { prettify } from '../lib/names.js';
import { isMuted, setMuted, isMusicOn, setMusicOn } from '../lib/sound.js';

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
  const skipAfk = useStore((s) => s.skipAfk);
  const leaveRoom = useStore((s) => s.leaveRoom);
  const pickCharacter = useStore((s) => s.pickCharacter);
  const showToast = useStore((s) => s.showToast);

  const [selectedPawn, setSelectedPawn] = useState<number | null>(null);
  const [muted, setMutedState] = useState(isMuted());
  const [music, setMusicState] = useState(isMusicOn());

  const mySeat: number | null = useMemo(() => {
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
    const side = game.players[mySeat]!.side;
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
    const seats = room.seats;
    const occupied = seats.length;
    const mySeatInfo = mySeat != null ? seats[mySeat] : undefined;
    const myChar = mySeatInfo?.character ?? null;
    const taken = new Set(seats.map((s) => s.character).filter(Boolean) as string[]);
    const allBeforeMePicked = mySeat != null && seats.slice(0, mySeat).every((s) => s.character);
    const canPick = mySeat != null && !myChar && allBeforeMePicked;
    const allReady = occupied === room.capacity && seats.every((s) => s.character);
    const amCreator = mySeatInfo?.isCreator ?? false;
    const chars = ['samurai', 'kitsune', 'oni', 'daruma'];

    return (
      <div className="center-screen">
        <div className="panel" style={{ width: 'min(520px, 94vw)' }}>
          <div className="row">
            <h2 style={{ margin: 0 }}>{room.name}</h2>
            <div className="spacer" />
            <span className="room-code">{room.code}</span>
          </div>
          <p className="muted">
            Sala para {room.capacity} jogadores. Compartilhe o código. Cada um escolhe o peão na
            ordem de entrada (o criador primeiro).
          </p>

          <div className="stack" style={{ margin: '14px 0' }}>
            {seats.map((s, i) => {
              const theme = s.character ? PLAYER_THEMES[s.character] : null;
              const yourTurn = !s.character && seats.slice(0, i).every((p) => p.character);
              return (
                <div key={s.seat} className="seat-row">
                  <div className="seat-order">{i + 1}º</div>
                  {theme ? (
                    <img src={theme.img} alt="" className="seat-avatar" />
                  ) : (
                    <div className="seat-avatar placeholder">?</div>
                  )}
                  <div>
                    <strong>
                      {s.username ?? 'Aguardando…'} {s.isCreator ? '👑' : ''}
                    </strong>
                    <div className="muted">
                      {s.character
                        ? `${theme?.name} pronto`
                        : yourTurn
                          ? 'escolhendo…'
                          : 'aguardando vez'}
                      {s.userId && !s.connected ? ' · offline' : ''}
                    </div>
                  </div>
                </div>
              );
            })}
            {Array.from({ length: room.capacity - occupied }).map((_, i) => (
              <div key={`empty-${i}`} className="seat-row empty">
                <div className="seat-order">{occupied + i + 1}º</div>
                <div className="seat-avatar placeholder">+</div>
                <span className="muted">Vaga aberta…</span>
              </div>
            ))}
          </div>

          {/* Escolha de personagem */}
          {canPick ? (
            <div className="char-picker">
              <p className="muted">Escolha seu peão:</p>
              <div className="char-grid">
                {chars.map((c) => {
                  const t = PLAYER_THEMES[c]!;
                  const used = taken.has(c);
                  return (
                    <button
                      key={c}
                      className="char-option"
                      disabled={used}
                      onClick={() => pickCharacter(c).catch((e) => showToast((e as Error).message))}
                      style={{ borderColor: t.color }}
                    >
                      <img src={t.img} alt={t.name} />
                      <span>{t.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : myChar ? (
            <p className="muted" style={{ textAlign: 'center' }}>
              Você escolheu <strong>{PLAYER_THEMES[myChar]?.name}</strong>.
            </p>
          ) : (
            <p className="muted" style={{ textAlign: 'center' }}>
              Aguarde sua vez de escolher o peão.
            </p>
          )}

          <div className="row" style={{ marginTop: 14 }}>
            {amCreator && (
              <button
                className="btn"
                disabled={!allReady}
                onClick={() => startGame().catch((e) => showToast((e as Error).message))}
              >
                {allReady ? 'Começar partida' : `Aguardando (${occupied}/${room.capacity})`}
              </button>
            )}
            {!amCreator && (
              <span className="muted">
                {allReady ? 'Aguardando o criador iniciar…' : 'Aguardando jogadores…'}
              </span>
            )}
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
  const currentSide = game.players[game.current]!.side;
  const currentTheme = themeForSide(currentSide);
  const currentSeatInfo = room.seats.find((s) => s.seat === game.current);
  const currentOffline =
    !!currentSeatInfo && !currentSeatInfo.connected && game.phase !== 'finished' && !isMyTurn;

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
          <button
            className="btn ghost"
            title={music ? 'Desligar música' : 'Música de fundo'}
            onClick={() => {
              const next = !music;
              setMusicOn(next);
              setMusicState(next);
            }}
          >
            {music ? '🎵' : '🎶'}
          </button>
          <button
            className="btn ghost"
            title={muted ? 'Ativar som' : 'Silenciar'}
            onClick={() => {
              const next = !muted;
              setMuted(next);
              setMutedState(next);
            }}
          >
            {muted ? '🔇' : '🔊'}
          </button>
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
              Vez de {currentTheme.name}
              {currentOffline ? ' (ausente)' : '…'}
            </p>
          )}

          {currentOffline && (
            <button
              className="btn secondary"
              onClick={() => skipAfk().catch((e) => showToast((e as Error).message))}
            >
              Jogador ausente — pular a vez
            </button>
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
          winnerSide={game.players[game.winner]!.side}
          winnerName={room.seats.find((s) => s.seat === game.winner)?.username ?? themeForSide(game.players[game.winner]!.side).name}
          youWon={game.winner === mySeat}
          onLeave={() => leaveRoom()}
        />
      )}
    </div>
  );
}
