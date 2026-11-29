import { PAWNS_PER_PLAYER, SAFE_LEN, TRACK_LEN, safeEntrance, slideAtTip, startExit, } from './board.js';
import { buildShuffledDeck } from './cards.js';
import { shuffle } from './rng.js';
const DEFAULT_SEED = 0x1234_5678;
// ---------------------------------------------------------------------------
// Criação e início
// ---------------------------------------------------------------------------
export function createGame(opts) {
    const seed = opts.seed ?? DEFAULT_SEED;
    const { deck, state: rngState } = buildShuffledDeck(seed);
    const players = opts.seats.map((s) => ({
        color: s.color,
        side: s.side,
        userId: s.userId ?? null,
        pawns: Array.from({ length: PAWNS_PER_PLAYER }, () => ({ state: 'start' })),
    }));
    return {
        roomId: opts.roomId,
        players,
        deck,
        discard: [],
        current: 0,
        drawn: null,
        pendingExtraDraw: false,
        phase: 'draw',
        winner: null,
        log: [`Partida criada. ${players[0].color} começa.`],
        rngState,
    };
}
// ---------------------------------------------------------------------------
// Movimento puro de peões (passo a passo)
// ---------------------------------------------------------------------------
function stepForward(p, side) {
    if (p.state === 'track') {
        if (p.pos === safeEntrance(side)) {
            return { state: 'safe', index: 0 };
        }
        return { state: 'track', pos: (p.pos + 1) % TRACK_LEN };
    }
    if (p.state === 'safe') {
        if (p.index === SAFE_LEN - 1)
            return { state: 'home' };
        return { state: 'safe', index: p.index + 1 };
    }
    // start/home não andam para frente por passo
    return null;
}
/** Avança `steps` para a frente; null se passar do Home ou peão imóvel. */
export function advanceForward(p, side, steps) {
    let cur = p;
    for (let i = 0; i < steps; i++) {
        const next = stepForward(cur, side);
        if (!next)
            return null;
        cur = next;
    }
    return cur;
}
/** Recua `steps` no circuito (só peões em track). */
export function advanceBackward(p, steps) {
    if (p.state !== 'track')
        return null;
    let pos = p.pos;
    for (let i = 0; i < steps; i++)
        pos = (pos - 1 + TRACK_LEN) % TRACK_LEN;
    return { state: 'track', pos };
}
// ---------------------------------------------------------------------------
// Utilitários de estado
// ---------------------------------------------------------------------------
function clone(state) {
    return structuredClone(state);
}
function getPawn(state, ref) {
    return state.players[ref.seat].pawns[ref.pawnId];
}
function setPawn(state, ref, p) {
    state.players[ref.seat].pawns[ref.pawnId] = p;
}
function bump(state, ref) {
    setPawn(state, ref, { state: 'start' });
}
function sidePawnsOnTrack(state, pos, exclude) {
    const out = [];
    for (let seat = 0; seat < state.players.length; seat++) {
        const pawns = state.players[seat].pawns;
        for (let i = 0; i < pawns.length; i++) {
            if (exclude && exclude.seat === seat && exclude.pawnId === i)
                continue;
            const p = pawns[i];
            if (p.state === 'track' && p.pos === pos)
                out.push({ seat, pawnId: i });
        }
    }
    return out;
}
function ownSafeOccupant(state, seat, index, exclude) {
    const pawns = state.players[seat].pawns;
    for (let i = 0; i < pawns.length; i++) {
        if (exclude && exclude.seat === seat && exclude.pawnId === i)
            continue;
        const p = pawns[i];
        if (p.state === 'safe' && p.index === index)
            return { seat, pawnId: i };
    }
    return null;
}
/**
 * Coloca o peão `ref` em `landing`, resolvendo bump e escorregador.
 * Muta `state`. Devolve bumps ou erro.
 */
function settleLanding(state, ref, landing) {
    const side = state.players[ref.seat].side;
    const bumped = [];
    if (landing.state === 'track') {
        const slide = slideAtTip(landing.pos);
        if (slide && slide.ownerSide !== side) {
            // Escorregador de outra cor: desliza e bumpa todos no caminho (inclusive os seus).
            for (const pos of slide.path) {
                for (const other of sidePawnsOnTrack(state, pos, ref)) {
                    bump(state, other);
                    bumped.push(other);
                }
            }
            setPawn(state, ref, { state: 'track', pos: slide.end });
            return { ok: true, bumped, slid: true };
        }
        // Pouso normal.
        const occupants = sidePawnsOnTrack(state, landing.pos, ref);
        for (const occ of occupants) {
            if (occ.seat === ref.seat) {
                return { ok: false, reason: 'Casa ocupada por peão da própria cor.' };
            }
        }
        for (const occ of occupants) {
            bump(state, occ);
            bumped.push(occ);
        }
        setPawn(state, ref, landing);
        return { ok: true, bumped, slid: false };
    }
    if (landing.state === 'safe') {
        const occ = ownSafeOccupant(state, ref.seat, landing.index, ref);
        if (occ)
            return { ok: false, reason: 'Casa da zona segura ocupada.' };
        setPawn(state, ref, landing);
        return { ok: true, bumped, slid: false };
    }
    // home: sem conflito de ocupação.
    setPawn(state, ref, landing);
    return { ok: true, bumped, slid: false };
}
/** Aplica escorregador se o peão `ref` estiver numa ponta de outra cor (pós-swap/sorry). */
function applySlide(state, ref) {
    const p = getPawn(state, ref);
    if (p.state !== 'track')
        return { bumped: [], slid: false };
    const side = state.players[ref.seat].side;
    const slide = slideAtTip(p.pos);
    if (!slide || slide.ownerSide === side)
        return { bumped: [], slid: false };
    const bumped = [];
    for (const pos of slide.path) {
        for (const other of sidePawnsOnTrack(state, pos, ref)) {
            bump(state, other);
            bumped.push(other);
        }
    }
    setPawn(state, ref, { state: 'track', pos: slide.end });
    return { bumped, slid: true };
}
// ---------------------------------------------------------------------------
// Descrições (log)
// ---------------------------------------------------------------------------
function locLabel(p) {
    switch (p.state) {
        case 'start':
            return 'Start';
        case 'track':
            return `casa ${p.pos}`;
        case 'safe':
            return `zona segura ${p.index}`;
        case 'home':
            return 'Home';
    }
}
// ---------------------------------------------------------------------------
// Resolver uma jogada (validação + aplicação, sem transição de fase)
// ---------------------------------------------------------------------------
export function resolveMove(state, move) {
    if (state.phase !== 'move' || !state.drawn) {
        return { ok: false, reason: 'Não há carta comprada para jogar.' };
    }
    const card = state.drawn;
    const seat = state.current;
    const side = state.players[seat].side;
    const next = clone(state);
    const color = next.players[seat].color;
    const ownRef = (pawnId) => ({ seat, pawnId });
    function validPawnId(id) {
        return Number.isInteger(id) && id >= 0 && id < PAWNS_PER_PLAYER;
    }
    // ---- leaveStart (cartas 1 e 2) ----
    if (move.type === 'leaveStart') {
        if (card.value !== 1 && card.value !== 2) {
            return { ok: false, reason: 'Carta não permite sair do Start.' };
        }
        if (!validPawnId(move.pawnId))
            return { ok: false, reason: 'Peão inválido.' };
        const ref = ownRef(move.pawnId);
        const from = getPawn(next, ref);
        if (from.state !== 'start')
            return { ok: false, reason: 'Peão não está no Start.' };
        const landing = { state: 'track', pos: startExit(side) };
        const res = settleLanding(next, ref, landing);
        if (!res.ok)
            return res;
        const to = getPawn(next, ref);
        const effect = {
            moved: [{ ref, from, to, slid: res.slid }],
            bumped: res.bumped,
            slid: res.slid,
            description: `${color} tira peão do Start para a ${locLabel(to)}.`,
        };
        return { ok: true, state: next, effect };
    }
    // ---- forward ----
    if (move.type === 'forward') {
        const expected = forwardStepsForCard(card);
        if (!expected.includes(move.steps)) {
            return { ok: false, reason: 'Passos não correspondem à carta.' };
        }
        if (!validPawnId(move.pawnId))
            return { ok: false, reason: 'Peão inválido.' };
        const ref = ownRef(move.pawnId);
        const from = getPawn(next, ref);
        if (from.state !== 'track' && from.state !== 'safe') {
            return { ok: false, reason: 'Peão não pode andar para frente.' };
        }
        const landing = advanceForward(from, side, move.steps);
        if (!landing)
            return { ok: false, reason: 'Jogada passa do Home / inválida.' };
        const res = settleLanding(next, ref, landing);
        if (!res.ok)
            return res;
        const to = getPawn(next, ref);
        const effect = {
            moved: [{ ref, from, to, slid: res.slid }],
            bumped: res.bumped,
            slid: res.slid,
            description: `${color} anda ${move.steps} (peão ${move.pawnId}) até ${locLabel(to)}.`,
        };
        return { ok: true, state: next, effect };
    }
    // ---- backward (carta 4 = 4, carta 10 = 1) ----
    if (move.type === 'backward') {
        const expected = backwardStepsForCard(card);
        if (expected === null || expected !== move.steps) {
            return { ok: false, reason: 'Recuo não permitido por esta carta.' };
        }
        if (!validPawnId(move.pawnId))
            return { ok: false, reason: 'Peão inválido.' };
        const ref = ownRef(move.pawnId);
        const from = getPawn(next, ref);
        if (from.state !== 'track') {
            return { ok: false, reason: 'Só peões no circuito recuam.' };
        }
        const landing = advanceBackward(from, move.steps);
        if (!landing)
            return { ok: false, reason: 'Recuo inválido.' };
        const res = settleLanding(next, ref, landing);
        if (!res.ok)
            return res;
        const to = getPawn(next, ref);
        const effect = {
            moved: [{ ref, from, to, slid: res.slid }],
            bumped: res.bumped,
            slid: res.slid,
            description: `${color} recua ${move.steps} (peão ${move.pawnId}) até ${locLabel(to)}.`,
        };
        return { ok: true, state: next, effect };
    }
    // ---- split7 ----
    if (move.type === 'split7') {
        if (card.value !== 7)
            return { ok: false, reason: 'Divisão só com a carta 7.' };
        if (move.parts.length !== 2)
            return { ok: false, reason: 'A divisão precisa de 2 peões.' };
        const [a, b] = move.parts;
        if (!a || !b)
            return { ok: false, reason: 'Partes inválidas.' };
        if (a.pawnId === b.pawnId)
            return { ok: false, reason: 'Use dois peões diferentes.' };
        if (!validPawnId(a.pawnId) || !validPawnId(b.pawnId)) {
            return { ok: false, reason: 'Peão inválido.' };
        }
        if (a.steps < 1 || b.steps < 1 || a.steps + b.steps !== 7) {
            return { ok: false, reason: 'As metades devem somar 7.' };
        }
        const moved = [];
        const bumped = [];
        let slid = false;
        for (const part of move.parts) {
            const ref = ownRef(part.pawnId);
            const from = getPawn(next, ref);
            if (from.state !== 'track' && from.state !== 'safe') {
                return { ok: false, reason: 'Peão não pode andar para frente.' };
            }
            const landing = advanceForward(from, side, part.steps);
            if (!landing)
                return { ok: false, reason: 'Metade passa do Home / inválida.' };
            const res = settleLanding(next, ref, landing);
            if (!res.ok)
                return res;
            moved.push({ ref, from, to: getPawn(next, ref), slid: res.slid });
            bumped.push(...res.bumped);
            slid = slid || res.slid;
        }
        const effect = {
            moved,
            bumped,
            slid,
            description: `${color} divide o 7 (${a.steps}+${b.steps}).`,
        };
        return { ok: true, state: next, effect };
    }
    // ---- swap11 ----
    if (move.type === 'swap11') {
        if (card.value !== 11)
            return { ok: false, reason: 'Troca só com a carta 11.' };
        if (!validPawnId(move.pawnId))
            return { ok: false, reason: 'Peão inválido.' };
        const ownR = ownRef(move.pawnId);
        const tgt = move.target;
        if (tgt.seat === seat)
            return { ok: false, reason: 'A troca é com o adversário.' };
        if (!validPawnId(tgt.pawnId))
            return { ok: false, reason: 'Alvo inválido.' };
        const ownFrom = getPawn(next, ownR);
        const tgtFrom = getPawn(next, tgt);
        if (ownFrom.state !== 'track' || tgtFrom.state !== 'track') {
            return { ok: false, reason: 'Troca só entre peões no circuito.' };
        }
        // Troca de posições.
        setPawn(next, ownR, { state: 'track', pos: tgtFrom.pos });
        setPawn(next, tgt, { state: 'track', pos: ownFrom.pos });
        const bumped = [];
        const s1 = applySlide(next, ownR);
        const s2 = applySlide(next, tgt);
        bumped.push(...s1.bumped, ...s2.bumped);
        const effect = {
            moved: [
                { ref: ownR, from: ownFrom, to: getPawn(next, ownR), slid: s1.slid },
                { ref: tgt, from: tgtFrom, to: getPawn(next, tgt), slid: s2.slid },
            ],
            bumped,
            slid: s1.slid || s2.slid,
            description: `${color} troca de lugar com o adversário (carta 11).`,
        };
        return { ok: true, state: next, effect };
    }
    // ---- sorry ----
    if (move.type === 'sorry') {
        if (card.value !== 'sorry')
            return { ok: false, reason: 'Jogada Sorry! exige a carta Sorry!.' };
        if (!validPawnId(move.pawnId))
            return { ok: false, reason: 'Peão inválido.' };
        const ownR = ownRef(move.pawnId);
        const tgt = move.target;
        if (tgt.seat === seat)
            return { ok: false, reason: 'O alvo é um peão adversário.' };
        if (!validPawnId(tgt.pawnId))
            return { ok: false, reason: 'Alvo inválido.' };
        const ownFrom = getPawn(next, ownR);
        const tgtFrom = getPawn(next, tgt);
        if (ownFrom.state !== 'start')
            return { ok: false, reason: 'O peão precisa estar no Start.' };
        if (tgtFrom.state !== 'track')
            return { ok: false, reason: 'O alvo precisa estar no circuito.' };
        const targetPos = tgtFrom.pos;
        bump(next, tgt); // adversário volta ao Start
        setPawn(next, ownR, { state: 'track', pos: targetPos });
        const slideRes = applySlide(next, ownR);
        const effect = {
            moved: [{ ref: ownR, from: ownFrom, to: getPawn(next, ownR), slid: slideRes.slid }],
            bumped: [tgt, ...slideRes.bumped],
            slid: slideRes.slid,
            description: `${color} usa Sorry! e manda o adversário ao Start.`,
        };
        return { ok: true, state: next, effect };
    }
    return { ok: false, reason: 'Jogada desconhecida.' };
}
// ---------------------------------------------------------------------------
// Passos esperados por carta
// ---------------------------------------------------------------------------
function forwardStepsForCard(card) {
    switch (card.value) {
        case 1:
            return [1];
        case 2:
            return [2];
        case 3:
            return [3];
        case 5:
            return [5];
        case 7:
            return [7];
        case 8:
            return [8];
        case 10:
            return [10];
        case 11:
            return [11];
        case 12:
            return [12];
        default:
            return []; // 4 e sorry não andam para frente
    }
}
function backwardStepsForCard(card) {
    if (card.value === 4)
        return 4;
    if (card.value === 10)
        return 1;
    return null;
}
// ---------------------------------------------------------------------------
// Jogadas legais
// ---------------------------------------------------------------------------
export function getLegalMoves(state, seat = state.current) {
    if (state.phase !== 'move' || !state.drawn || state.current !== seat)
        return [];
    const card = state.drawn;
    const candidates = [];
    const pawns = state.players[seat].pawns;
    // leaveStart
    if (card.value === 1 || card.value === 2) {
        for (let i = 0; i < pawns.length; i++) {
            if (pawns[i].state === 'start')
                candidates.push({ type: 'leaveStart', pawnId: i });
        }
    }
    // forward
    const fwd = forwardStepsForCard(card);
    if (fwd.length > 0) {
        const steps = fwd[0];
        for (let i = 0; i < pawns.length; i++) {
            const s = pawns[i].state;
            if (s === 'track' || s === 'safe')
                candidates.push({ type: 'forward', pawnId: i, steps });
        }
    }
    // backward
    const back = backwardStepsForCard(card);
    if (back !== null) {
        for (let i = 0; i < pawns.length; i++) {
            if (pawns[i].state === 'track')
                candidates.push({ type: 'backward', pawnId: i, steps: back });
        }
    }
    // split7
    if (card.value === 7) {
        const movable = [];
        for (let i = 0; i < pawns.length; i++) {
            const s = pawns[i].state;
            if (s === 'track' || s === 'safe')
                movable.push(i);
        }
        for (let x = 0; x < movable.length; x++) {
            for (let y = 0; y < movable.length; y++) {
                if (x === y)
                    continue;
                for (let a = 1; a <= 6; a++) {
                    const b = 7 - a;
                    candidates.push({
                        type: 'split7',
                        parts: [
                            { pawnId: movable[x], steps: a },
                            { pawnId: movable[y], steps: b },
                        ],
                    });
                }
            }
        }
    }
    // swap11 — pode trocar com qualquer adversário no circuito.
    if (card.value === 11) {
        for (let i = 0; i < pawns.length; i++) {
            if (pawns[i].state !== 'track')
                continue;
            for (let os = 0; os < state.players.length; os++) {
                if (os === seat)
                    continue;
                const opp = state.players[os].pawns;
                for (let j = 0; j < opp.length; j++) {
                    if (opp[j].state === 'track') {
                        candidates.push({ type: 'swap11', pawnId: i, target: { seat: os, pawnId: j } });
                    }
                }
            }
        }
    }
    // sorry — alvo é qualquer adversário no circuito.
    if (card.value === 'sorry') {
        for (let i = 0; i < pawns.length; i++) {
            if (pawns[i].state !== 'start')
                continue;
            for (let os = 0; os < state.players.length; os++) {
                if (os === seat)
                    continue;
                const opp = state.players[os].pawns;
                for (let j = 0; j < opp.length; j++) {
                    if (opp[j].state === 'track') {
                        candidates.push({ type: 'sorry', pawnId: i, target: { seat: os, pawnId: j } });
                    }
                }
            }
        }
    }
    const legal = [];
    const seen = new Set();
    for (const move of candidates) {
        const res = resolveMove(state, move);
        if (res.ok) {
            const key = JSON.stringify(move);
            if (seen.has(key))
                continue;
            seen.add(key);
            legal.push({ move, effect: res.effect });
        }
    }
    return legal;
}
// ---------------------------------------------------------------------------
// Comprar carta
// ---------------------------------------------------------------------------
export function drawCard(state) {
    if (state.phase !== 'draw')
        return state;
    const next = clone(state);
    if (next.deck.length === 0) {
        // Reembaralhar o descarte.
        const { items, state: rngState } = shuffle(next.discard, next.rngState);
        next.deck = items;
        next.discard = [];
        next.rngState = rngState;
        next.log.push('Baralho reembaralhado a partir do descarte.');
    }
    const card = next.deck.pop() ?? null;
    next.drawn = card;
    next.phase = 'move';
    next.lastEffect = null;
    if (card) {
        next.log.push(`${next.players[next.current].color} comprou ${labelOf(card)}.`);
    }
    return next;
}
function labelOf(card) {
    return card.value === 'sorry' ? 'Sorry!' : `${card.value}`;
}
// ---------------------------------------------------------------------------
// Aplicar jogada (com transições de fase)
// ---------------------------------------------------------------------------
export function hasWon(state, seat) {
    return state.players[seat].pawns.every((p) => p.state === 'home');
}
/**
 * Pula a vez do jogador atual (usado quando ele está ausente/desconectado).
 * Descarta a carta comprada, se houver, e passa para o próximo.
 */
export function skipTurn(state) {
    if (state.phase === 'finished')
        return state;
    const next = clone(state);
    const seat = next.current;
    if (next.drawn) {
        next.discard.push(next.drawn);
        next.drawn = null;
    }
    next.pendingExtraDraw = false;
    next.lastEffect = null;
    next.log.push(`${next.players[seat].color} estava ausente e perdeu a vez.`);
    next.current = (seat + 1) % next.players.length;
    next.phase = 'draw';
    return next;
}
/** Deve passar a vez? (Nenhuma jogada legal com a carta comprada.) */
export function mustPass(state) {
    if (state.phase !== 'move' || !state.drawn)
        return false;
    return getLegalMoves(state).length === 0;
}
export function applyMove(state, move) {
    if (state.phase !== 'move' || !state.drawn) {
        return { ok: false, reason: 'Não é hora de jogar.' };
    }
    const seat = state.current;
    const card = state.drawn;
    // Passar a vez.
    if (move.type === 'pass') {
        if (!mustPass(state)) {
            return { ok: false, reason: 'Há jogada legal: não pode passar.' };
        }
        const next = clone(state);
        next.discard.push(card);
        next.drawn = null;
        next.pendingExtraDraw = false;
        next.lastEffect = null;
        next.log.push(`${next.players[seat].color} não tinha jogada e passou.`);
        next.current = (seat + 1) % next.players.length;
        next.phase = 'draw';
        return { ok: true, state: next, effect: { moved: [], bumped: [], slid: false, description: 'Passou a vez.' } };
    }
    const res = resolveMove(state, move);
    if (!res.ok)
        return res;
    const next = res.state;
    next.discard.push(card);
    next.drawn = null;
    next.lastEffect = res.effect;
    next.log.push(res.effect.description);
    // Vitória?
    if (hasWon(next, seat)) {
        next.phase = 'finished';
        next.winner = seat;
        next.pendingExtraDraw = false;
        next.log.push(`${next.players[seat].color} venceu! 🎉`);
        return { ok: true, state: next, effect: res.effect };
    }
    // Carta 2: compra e joga de novo.
    if (card.value === 2) {
        next.pendingExtraDraw = true;
        next.phase = 'draw';
        next.log.push(`${next.players[seat].color} jogou um 2 e compra de novo.`);
        return { ok: true, state: next, effect: res.effect };
    }
    // Passa a vez.
    next.pendingExtraDraw = false;
    next.current = (seat + 1) % next.players.length;
    next.phase = 'draw';
    return { ok: true, state: next, effect: res.effect };
}
export function toClientState(state) {
    const { deck, rngState: _rng, discard, ...rest } = state;
    return {
        ...rest,
        discard,
        deckCount: deck.length,
        discardCount: discard.length,
    };
}
//# sourceMappingURL=rules.js.map