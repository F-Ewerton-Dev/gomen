import { describe, it, expect } from 'vitest';
import {
  applyMove,
  drawCard,
  getLegalMoves,
  mustPass,
  resolveMove,
  startExit,
  safeEntrance,
  base,
} from '../src/index.js';
import { newGame, withDrawn, setPawn, clearPawns } from './helpers.js';

describe('1. Sair do Start (cartas 1 e 2)', () => {
  it('carta 1 tira peão do Start para base+4', () => {
    const g = withDrawn(newGame(), 1);
    const res = applyMove(g, { type: 'leaveStart', pawnId: 0 });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.state.players[0].pawns[0]).toEqual({ state: 'track', pos: startExit(0) });
  });

  it('carta 2 também tira do Start', () => {
    const g = withDrawn(newGame(), 2);
    const res = applyMove(g, { type: 'leaveStart', pawnId: 0 });
    expect(res.ok).toBe(true);
  });

  it('é ilegal sair do Start para casa ocupada por peão próprio', () => {
    const g = withDrawn(newGame(), 1);
    setPawn(g, 0, 1, { state: 'track', pos: startExit(0) });
    const res = resolveMove(g, { type: 'leaveStart', pawnId: 0 });
    expect(res.ok).toBe(false);
  });

  it('cartas 3+ não permitem sair do Start', () => {
    const g = withDrawn(newGame(), 3);
    const res = resolveMove(g, { type: 'leaveStart', pawnId: 0 });
    expect(res.ok).toBe(false);
  });
});

describe('2. Escorregador adversário desliza e bumpa todos no caminho', () => {
  it('desliza até o fim bumpando peões no caminho (inclusive os próprios)', () => {
    const g = withDrawn(newGame(), 3);
    clearPawns(g);
    // Short slide do azul (lado 2): ponta 31..34
    setPawn(g, 0, 0, { state: 'track', pos: 28 }); // vermelho que vai mover +3 -> 31
    setPawn(g, 0, 1, { state: 'track', pos: 32 }); // vermelho no caminho (deve ser bumpado)
    setPawn(g, 1, 0, { state: 'track', pos: 33 }); // azul no caminho (deve ser bumpado)
    const res = resolveMove(g, { type: 'forward', pawnId: 0, steps: 3 });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.state.players[0].pawns[0]).toEqual({ state: 'track', pos: 34 }); // fim do slide
    expect(res.state.players[0].pawns[1]).toEqual({ state: 'start' }); // próprio bumpado
    expect(res.state.players[1].pawns[0]).toEqual({ state: 'start' }); // adversário bumpado
    expect(res.effect.slid).toBe(true);
  });
});

describe('3. Escorregador da própria cor não desliza', () => {
  it('parar na ponta do próprio escorregador não faz nada', () => {
    const g = withDrawn(newGame(), 1);
    clearPawns(g);
    // Long slide do vermelho (lado 0): ponta 9
    setPawn(g, 0, 0, { state: 'track', pos: 8 });
    const res = resolveMove(g, { type: 'forward', pawnId: 0, steps: 1 });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.state.players[0].pawns[0]).toEqual({ state: 'track', pos: 9 });
    expect(res.effect.slid).toBe(false);
  });
});

describe('4. Recuar 4 e depois entrar na zona segura', () => {
  it('recuo 4 leva ao circuito e depois entra na safe', () => {
    const g = withDrawn(newGame(), 4);
    clearPawns(g);
    setPawn(g, 0, 0, { state: 'track', pos: startExit(0) }); // pos 4
    const back = resolveMove(g, { type: 'backward', pawnId: 0, steps: 4 });
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(back.state.players[0].pawns[0]).toEqual({ state: 'track', pos: 0 });

    const g2 = withDrawn(back.state, 5);
    g2.current = 0;
    const fwd = resolveMove(g2, { type: 'forward', pawnId: 0, steps: 5 });
    expect(fwd.ok).toBe(true);
    if (!fwd.ok) return;
    const p = fwd.state.players[0].pawns[0];
    expect(p.state).toBe('safe');
  });

  it('peão no Start ou na zona segura não recua', () => {
    const g = withDrawn(newGame(), 4);
    clearPawns(g);
    setPawn(g, 0, 0, { state: 'safe', index: 1 });
    const res = resolveMove(g, { type: 'backward', pawnId: 0, steps: 4 });
    expect(res.ok).toBe(false);
  });
});

describe('5. Home exige contagem exata', () => {
  it('entra no Home com a contagem exata', () => {
    const g = withDrawn(newGame(), 2);
    clearPawns(g);
    setPawn(g, 0, 0, { state: 'safe', index: 3 });
    const res = resolveMove(g, { type: 'forward', pawnId: 0, steps: 2 });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.state.players[0].pawns[0]).toEqual({ state: 'home' });
  });

  it('não entra se a carta passar do Home', () => {
    const g = withDrawn(newGame(), 3);
    clearPawns(g);
    setPawn(g, 0, 0, { state: 'safe', index: 3 });
    const res = resolveMove(g, { type: 'forward', pawnId: 0, steps: 3 });
    expect(res.ok).toBe(false);
  });
});

describe('6. 7 dividido', () => {
  it('divisão válida 4+3 entre dois peões (casas fora de pontas de escorregador)', () => {
    const g = withDrawn(newGame(), 7);
    clearPawns(g);
    setPawn(g, 0, 0, { state: 'track', pos: 10 });
    setPawn(g, 0, 1, { state: 'track', pos: 20 });
    const res = resolveMove(g, {
      type: 'split7',
      parts: [
        { pawnId: 0, steps: 4 }, // 10 -> 14 (casa comum)
        { pawnId: 1, steps: 3 }, // 20 -> 23 (casa comum)
      ],
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.state.players[0].pawns[0]).toEqual({ state: 'track', pos: 14 });
    expect(res.state.players[0].pawns[1]).toEqual({ state: 'track', pos: 23 });
  });

  it('divisão inválida: soma diferente de 7', () => {
    const g = withDrawn(newGame(), 7);
    clearPawns(g);
    setPawn(g, 0, 0, { state: 'track', pos: 10 });
    setPawn(g, 0, 1, { state: 'track', pos: 20 });
    const res = resolveMove(g, {
      type: 'split7',
      parts: [
        { pawnId: 0, steps: 3 },
        { pawnId: 1, steps: 3 },
      ],
    });
    expect(res.ok).toBe(false);
  });

  it('divisão inválida: metade passa do Home', () => {
    const g = withDrawn(newGame(), 7);
    clearPawns(g);
    setPawn(g, 0, 0, { state: 'safe', index: 4 }); // +2 passa do Home
    setPawn(g, 0, 1, { state: 'track', pos: 20 });
    const res = resolveMove(g, {
      type: 'split7',
      parts: [
        { pawnId: 0, steps: 2 },
        { pawnId: 1, steps: 5 },
      ],
    });
    expect(res.ok).toBe(false);
  });

  it('um peão pode terminar no Home usando parte do 7', () => {
    const g = withDrawn(newGame(), 7);
    clearPawns(g);
    setPawn(g, 0, 0, { state: 'safe', index: 3 }); // +2 -> Home
    setPawn(g, 0, 1, { state: 'track', pos: 20 }); // +5
    const res = resolveMove(g, {
      type: 'split7',
      parts: [
        { pawnId: 0, steps: 2 },
        { pawnId: 1, steps: 5 },
      ],
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.state.players[0].pawns[0]).toEqual({ state: 'home' });
  });
});

describe('7. Carta 11 sem jogada = perde a vez', () => {
  it('sem peão no circuito nem troca possível, não há jogada legal', () => {
    const g = withDrawn(newGame(), 11);
    clearPawns(g); // todos no Start
    expect(getLegalMoves(g).length).toBe(0);
    expect(mustPass(g)).toBe(true);
    const res = applyMove(g, { type: 'pass' });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.state.current).toBe(1);
  });

  it('troca de lugar com peão adversário funciona', () => {
    const g = withDrawn(newGame(), 11);
    clearPawns(g);
    setPawn(g, 0, 0, { state: 'track', pos: 5 });
    setPawn(g, 1, 0, { state: 'track', pos: 25 });
    const res = resolveMove(g, { type: 'swap11', pawnId: 0, target: { seat: 1, pawnId: 0 } });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.state.players[0].pawns[0]).toEqual({ state: 'track', pos: 25 });
    expect(res.state.players[1].pawns[0]).toEqual({ state: 'track', pos: 5 });
  });
});

describe('8. Sorry! sem peão no Start / sem alvo = perde a vez', () => {
  it('sem peão no Start não há Sorry!', () => {
    const g = withDrawn(newGame(), 'sorry');
    clearPawns(g);
    setPawn(g, 0, 0, { state: 'track', pos: 5 }); // nenhum no Start
    setPawn(g, 0, 1, { state: 'track', pos: 6 });
    setPawn(g, 0, 2, { state: 'track', pos: 7 });
    setPawn(g, 0, 3, { state: 'track', pos: 8 });
    setPawn(g, 1, 0, { state: 'track', pos: 25 });
    expect(getLegalMoves(g).length).toBe(0);
    expect(mustPass(g)).toBe(true);
  });

  it('sem alvo adversário no circuito não há Sorry!', () => {
    const g = withDrawn(newGame(), 'sorry');
    clearPawns(g); // vermelho no Start, azul no Start
    expect(getLegalMoves(g).length).toBe(0);
  });

  it('Sorry! válido manda o adversário ao Start', () => {
    const g = withDrawn(newGame(), 'sorry');
    clearPawns(g);
    setPawn(g, 1, 0, { state: 'track', pos: 20 });
    const res = resolveMove(g, { type: 'sorry', pawnId: 0, target: { seat: 1, pawnId: 0 } });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.state.players[0].pawns[0]).toEqual({ state: 'track', pos: 20 });
    expect(res.state.players[1].pawns[0]).toEqual({ state: 'start' });
  });
});

describe('9. Peão na zona segura é imune a Sorry!, 11 e bump', () => {
  it('não pode ser alvo de Sorry! nem de troca 11', () => {
    const sorryG = withDrawn(newGame(), 'sorry');
    clearPawns(sorryG);
    setPawn(sorryG, 1, 0, { state: 'safe', index: 1 }); // alvo na safe
    // vermelho tem peão no Start (seat 0 default) -> mas alvo não é válido
    const sorryMoves = getLegalMoves(sorryG);
    expect(sorryMoves.length).toBe(0);

    const swapG = withDrawn(newGame(), 11);
    clearPawns(swapG);
    setPawn(swapG, 0, 0, { state: 'track', pos: 5 });
    setPawn(swapG, 1, 0, { state: 'safe', index: 1 });
    const swaps = getLegalMoves(swapG).filter((m) => m.move.type === 'swap11');
    expect(swaps.length).toBe(0);
  });
});

describe('10. Baralho esgotado reembaralha o descarte', () => {
  it('ao comprar com baralho vazio, reembaralha o descarte', () => {
    const g = newGame();
    g.deck = [];
    g.discard = [
      { id: 'a', value: 3 },
      { id: 'b', value: 5 },
      { id: 'c', value: 8 },
    ];
    g.phase = 'draw';
    const res = drawCard(g);
    expect(res.drawn).not.toBeNull();
    expect(res.deck.length).toBe(2);
    expect(res.discard.length).toBe(0);
  });
});

describe('11. Vitória com 4 peões em Home', () => {
  it('colocar o 4º peão no Home encerra a partida', () => {
    const g = withDrawn(newGame(), 2);
    for (let i = 0; i < 3; i++) setPawn(g, 0, i, { state: 'home' });
    setPawn(g, 0, 3, { state: 'safe', index: 3 });
    const res = applyMove(g, { type: 'forward', pawnId: 3, steps: 2 });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.state.phase).toBe('finished');
    expect(res.state.winner).toBe(0);
  });
});

describe('Regras extras', () => {
  it('terminar em casa de adversário faz bump', () => {
    const g = withDrawn(newGame(), 1);
    clearPawns(g);
    setPawn(g, 0, 0, { state: 'track', pos: 3 });
    setPawn(g, 1, 0, { state: 'track', pos: 4 });
    const res = resolveMove(g, { type: 'forward', pawnId: 0, steps: 1 });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.state.players[0].pawns[0]).toEqual({ state: 'track', pos: 4 });
    expect(res.state.players[1].pawns[0]).toEqual({ state: 'start' });
  });

  it('carta 2 concede compra extra (pendingExtraDraw)', () => {
    const g = withDrawn(newGame(), 2);
    clearPawns(g);
    setPawn(g, 0, 0, { state: 'track', pos: 10 });
    const res = applyMove(g, { type: 'forward', pawnId: 0, steps: 2 });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.state.pendingExtraDraw).toBe(true);
    expect(res.state.current).toBe(0); // joga de novo
    expect(res.state.phase).toBe('draw');
  });

  it('carta 10 permite andar 10 ou recuar 1', () => {
    const g = withDrawn(newGame(), 10);
    clearPawns(g);
    setPawn(g, 0, 0, { state: 'track', pos: 10 });
    const moves = getLegalMoves(g);
    const fwd = moves.find((m) => m.move.type === 'forward');
    const back = moves.find((m) => m.move.type === 'backward');
    expect(fwd).toBeTruthy();
    expect(back).toBeTruthy();
  });

  it('não pode passar se houver jogada legal', () => {
    const g = withDrawn(newGame(), 1);
    const res = applyMove(g, { type: 'pass' });
    expect(res.ok).toBe(false);
  });

  it('entrada da zona segura é base+2', () => {
    expect(safeEntrance(0)).toBe(2);
    expect(safeEntrance(2)).toBe(base(2) + 2);
  });
});
