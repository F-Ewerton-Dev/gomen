// supabase/functions/game/index.ts
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.47.10";

// supabase/functions/_shared/engine/board.js
var SIDES = 4;
var SIDE_LEN = 15;
var TRACK_LEN = SIDES * SIDE_LEN;
var SAFE_LEN = 5;
var PAWNS_PER_PLAYER = 4;
function base(side) {
  return SIDE_LEN * side;
}
function startExit(side) {
  return base(side) + 4;
}
function safeEntrance(side) {
  return base(side) + 2;
}
function shortSlide(side) {
  const start = base(side) + 1;
  const end = base(side) + 4;
  return { ownerSide: side, start, end, path: range(start, end) };
}
function longSlide(side) {
  const start = base(side) + 9;
  const end = base(side) + 13;
  return { ownerSide: side, start, end, path: range(start, end) };
}
function allSlides() {
  const out = [];
  for (let k = 0; k < SIDES; k++) {
    out.push(shortSlide(k), longSlide(k));
  }
  return out;
}
function slideAtTip(pos) {
  for (const s of allSlides()) {
    if (s.start === pos)
      return s;
  }
  return null;
}
function range(a, b) {
  const out = [];
  for (let i = a; i <= b; i++)
    out.push(i);
  return out;
}

// supabase/functions/_shared/engine/rng.js
function nextRandom(state) {
  const a = state + 1831565813 | 0;
  let t = Math.imul(a ^ a >>> 15, 1 | a);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
  const value = ((t ^ t >>> 14) >>> 0) / 4294967296;
  return { value, state: a };
}
function shuffle(items, state) {
  const arr = items.slice();
  let s = state;
  for (let i = arr.length - 1; i > 0; i--) {
    const step = nextRandom(s);
    s = step.state;
    const j = Math.floor(step.value * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return { items: arr, state: s };
}

// supabase/functions/_shared/engine/cards.js
var CARD_COUNTS = [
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
  { value: "sorry", qty: 4 }
];
var DECK_SIZE = CARD_COUNTS.reduce((n, c) => n + c.qty, 0);
function buildDeck() {
  const deck = [];
  for (const { value, qty } of CARD_COUNTS) {
    for (let i = 0; i < qty; i++) {
      deck.push({ id: `${value}-${i}`, value });
    }
  }
  return deck;
}
function buildShuffledDeck(seed) {
  const { items, state } = shuffle(buildDeck(), seed);
  return { deck: items, state };
}

// supabase/functions/_shared/engine/rules.js
var DEFAULT_SEED = 305419896;
function createGame(opts) {
  const seed = opts.seed ?? DEFAULT_SEED;
  const { deck, state: rngState } = buildShuffledDeck(seed);
  const players = opts.seats.map((s) => ({
    color: s.color,
    side: s.side,
    userId: s.userId ?? null,
    pawns: Array.from({ length: PAWNS_PER_PLAYER }, () => ({ state: "start" }))
  }));
  return {
    roomId: opts.roomId,
    players,
    deck,
    discard: [],
    current: 0,
    drawn: null,
    pendingExtraDraw: false,
    phase: "draw",
    winner: null,
    log: [`Partida criada. ${players[0].color} come\xE7a.`],
    rngState
  };
}
function stepForward(p, side) {
  if (p.state === "track") {
    if (p.pos === safeEntrance(side)) {
      return { state: "safe", index: 0 };
    }
    return { state: "track", pos: (p.pos + 1) % TRACK_LEN };
  }
  if (p.state === "safe") {
    if (p.index === SAFE_LEN - 1)
      return { state: "home" };
    return { state: "safe", index: p.index + 1 };
  }
  return null;
}
function advanceForward(p, side, steps) {
  let cur = p;
  for (let i = 0; i < steps; i++) {
    const next = stepForward(cur, side);
    if (!next)
      return null;
    cur = next;
  }
  return cur;
}
function advanceBackward(p, steps) {
  if (p.state !== "track")
    return null;
  let pos = p.pos;
  for (let i = 0; i < steps; i++)
    pos = (pos - 1 + TRACK_LEN) % TRACK_LEN;
  return { state: "track", pos };
}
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
  setPawn(state, ref, { state: "start" });
}
function sidePawnsOnTrack(state, pos, exclude) {
  const out = [];
  for (let seat = 0; seat < state.players.length; seat++) {
    const pawns = state.players[seat].pawns;
    for (let i = 0; i < pawns.length; i++) {
      if (exclude && exclude.seat === seat && exclude.pawnId === i)
        continue;
      const p = pawns[i];
      if (p.state === "track" && p.pos === pos)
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
    if (p.state === "safe" && p.index === index)
      return { seat, pawnId: i };
  }
  return null;
}
function settleLanding(state, ref, landing) {
  const side = state.players[ref.seat].side;
  const bumped = [];
  if (landing.state === "track") {
    const slide = slideAtTip(landing.pos);
    if (slide && slide.ownerSide !== side) {
      for (const pos of slide.path) {
        for (const other of sidePawnsOnTrack(state, pos, ref)) {
          bump(state, other);
          bumped.push(other);
        }
      }
      setPawn(state, ref, { state: "track", pos: slide.end });
      return { ok: true, bumped, slid: true };
    }
    const occupants = sidePawnsOnTrack(state, landing.pos, ref);
    for (const occ of occupants) {
      if (occ.seat === ref.seat) {
        return { ok: false, reason: "Casa ocupada por pe\xE3o da pr\xF3pria cor." };
      }
    }
    for (const occ of occupants) {
      bump(state, occ);
      bumped.push(occ);
    }
    setPawn(state, ref, landing);
    return { ok: true, bumped, slid: false };
  }
  if (landing.state === "safe") {
    const occ = ownSafeOccupant(state, ref.seat, landing.index, ref);
    if (occ)
      return { ok: false, reason: "Casa da zona segura ocupada." };
    setPawn(state, ref, landing);
    return { ok: true, bumped, slid: false };
  }
  setPawn(state, ref, landing);
  return { ok: true, bumped, slid: false };
}
function applySlide(state, ref) {
  const p = getPawn(state, ref);
  if (p.state !== "track")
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
  setPawn(state, ref, { state: "track", pos: slide.end });
  return { bumped, slid: true };
}
function locLabel(p) {
  switch (p.state) {
    case "start":
      return "Start";
    case "track":
      return `casa ${p.pos}`;
    case "safe":
      return `zona segura ${p.index}`;
    case "home":
      return "Home";
  }
}
function resolveMove(state, move) {
  if (state.phase !== "move" || !state.drawn) {
    return { ok: false, reason: "N\xE3o h\xE1 carta comprada para jogar." };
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
  if (move.type === "leaveStart") {
    if (card.value !== 1 && card.value !== 2) {
      return { ok: false, reason: "Carta n\xE3o permite sair do Start." };
    }
    if (!validPawnId(move.pawnId))
      return { ok: false, reason: "Pe\xE3o inv\xE1lido." };
    const ref = ownRef(move.pawnId);
    const from = getPawn(next, ref);
    if (from.state !== "start")
      return { ok: false, reason: "Pe\xE3o n\xE3o est\xE1 no Start." };
    const landing = { state: "track", pos: startExit(side) };
    const res = settleLanding(next, ref, landing);
    if (!res.ok)
      return res;
    const to = getPawn(next, ref);
    const effect = {
      moved: [{ ref, from, to, slid: res.slid }],
      bumped: res.bumped,
      slid: res.slid,
      description: `${color} tira pe\xE3o do Start para a ${locLabel(to)}.`
    };
    return { ok: true, state: next, effect };
  }
  if (move.type === "forward") {
    const expected = forwardStepsForCard(card);
    if (!expected.includes(move.steps)) {
      return { ok: false, reason: "Passos n\xE3o correspondem \xE0 carta." };
    }
    if (!validPawnId(move.pawnId))
      return { ok: false, reason: "Pe\xE3o inv\xE1lido." };
    const ref = ownRef(move.pawnId);
    const from = getPawn(next, ref);
    if (from.state !== "track" && from.state !== "safe") {
      return { ok: false, reason: "Pe\xE3o n\xE3o pode andar para frente." };
    }
    const landing = advanceForward(from, side, move.steps);
    if (!landing)
      return { ok: false, reason: "Jogada passa do Home / inv\xE1lida." };
    const res = settleLanding(next, ref, landing);
    if (!res.ok)
      return res;
    const to = getPawn(next, ref);
    const effect = {
      moved: [{ ref, from, to, slid: res.slid }],
      bumped: res.bumped,
      slid: res.slid,
      description: `${color} anda ${move.steps} (pe\xE3o ${move.pawnId}) at\xE9 ${locLabel(to)}.`
    };
    return { ok: true, state: next, effect };
  }
  if (move.type === "backward") {
    const expected = backwardStepsForCard(card);
    if (expected === null || expected !== move.steps) {
      return { ok: false, reason: "Recuo n\xE3o permitido por esta carta." };
    }
    if (!validPawnId(move.pawnId))
      return { ok: false, reason: "Pe\xE3o inv\xE1lido." };
    const ref = ownRef(move.pawnId);
    const from = getPawn(next, ref);
    if (from.state !== "track") {
      return { ok: false, reason: "S\xF3 pe\xF5es no circuito recuam." };
    }
    const landing = advanceBackward(from, move.steps);
    if (!landing)
      return { ok: false, reason: "Recuo inv\xE1lido." };
    const res = settleLanding(next, ref, landing);
    if (!res.ok)
      return res;
    const to = getPawn(next, ref);
    const effect = {
      moved: [{ ref, from, to, slid: res.slid }],
      bumped: res.bumped,
      slid: res.slid,
      description: `${color} recua ${move.steps} (pe\xE3o ${move.pawnId}) at\xE9 ${locLabel(to)}.`
    };
    return { ok: true, state: next, effect };
  }
  if (move.type === "split7") {
    if (card.value !== 7)
      return { ok: false, reason: "Divis\xE3o s\xF3 com a carta 7." };
    if (move.parts.length !== 2)
      return { ok: false, reason: "A divis\xE3o precisa de 2 pe\xF5es." };
    const [a, b] = move.parts;
    if (!a || !b)
      return { ok: false, reason: "Partes inv\xE1lidas." };
    if (a.pawnId === b.pawnId)
      return { ok: false, reason: "Use dois pe\xF5es diferentes." };
    if (!validPawnId(a.pawnId) || !validPawnId(b.pawnId)) {
      return { ok: false, reason: "Pe\xE3o inv\xE1lido." };
    }
    if (a.steps < 1 || b.steps < 1 || a.steps + b.steps !== 7) {
      return { ok: false, reason: "As metades devem somar 7." };
    }
    const moved = [];
    const bumped = [];
    let slid = false;
    for (const part of move.parts) {
      const ref = ownRef(part.pawnId);
      const from = getPawn(next, ref);
      if (from.state !== "track" && from.state !== "safe") {
        return { ok: false, reason: "Pe\xE3o n\xE3o pode andar para frente." };
      }
      const landing = advanceForward(from, side, part.steps);
      if (!landing)
        return { ok: false, reason: "Metade passa do Home / inv\xE1lida." };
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
      description: `${color} divide o 7 (${a.steps}+${b.steps}).`
    };
    return { ok: true, state: next, effect };
  }
  if (move.type === "swap11") {
    if (card.value !== 11)
      return { ok: false, reason: "Troca s\xF3 com a carta 11." };
    if (!validPawnId(move.pawnId))
      return { ok: false, reason: "Pe\xE3o inv\xE1lido." };
    const ownR = ownRef(move.pawnId);
    const tgt = move.target;
    if (tgt.seat === seat)
      return { ok: false, reason: "A troca \xE9 com o advers\xE1rio." };
    if (!validPawnId(tgt.pawnId))
      return { ok: false, reason: "Alvo inv\xE1lido." };
    const ownFrom = getPawn(next, ownR);
    const tgtFrom = getPawn(next, tgt);
    if (ownFrom.state !== "track" || tgtFrom.state !== "track") {
      return { ok: false, reason: "Troca s\xF3 entre pe\xF5es no circuito." };
    }
    setPawn(next, ownR, { state: "track", pos: tgtFrom.pos });
    setPawn(next, tgt, { state: "track", pos: ownFrom.pos });
    const bumped = [];
    const s1 = applySlide(next, ownR);
    const s2 = applySlide(next, tgt);
    bumped.push(...s1.bumped, ...s2.bumped);
    const effect = {
      moved: [
        { ref: ownR, from: ownFrom, to: getPawn(next, ownR), slid: s1.slid },
        { ref: tgt, from: tgtFrom, to: getPawn(next, tgt), slid: s2.slid }
      ],
      bumped,
      slid: s1.slid || s2.slid,
      description: `${color} troca de lugar com o advers\xE1rio (carta 11).`
    };
    return { ok: true, state: next, effect };
  }
  if (move.type === "sorry") {
    if (card.value !== "sorry")
      return { ok: false, reason: "Jogada Sorry! exige a carta Sorry!." };
    if (!validPawnId(move.pawnId))
      return { ok: false, reason: "Pe\xE3o inv\xE1lido." };
    const ownR = ownRef(move.pawnId);
    const tgt = move.target;
    if (tgt.seat === seat)
      return { ok: false, reason: "O alvo \xE9 um pe\xE3o advers\xE1rio." };
    if (!validPawnId(tgt.pawnId))
      return { ok: false, reason: "Alvo inv\xE1lido." };
    const ownFrom = getPawn(next, ownR);
    const tgtFrom = getPawn(next, tgt);
    if (ownFrom.state !== "start")
      return { ok: false, reason: "O pe\xE3o precisa estar no Start." };
    if (tgtFrom.state !== "track")
      return { ok: false, reason: "O alvo precisa estar no circuito." };
    const targetPos = tgtFrom.pos;
    bump(next, tgt);
    setPawn(next, ownR, { state: "track", pos: targetPos });
    const slideRes = applySlide(next, ownR);
    const effect = {
      moved: [{ ref: ownR, from: ownFrom, to: getPawn(next, ownR), slid: slideRes.slid }],
      bumped: [tgt, ...slideRes.bumped],
      slid: slideRes.slid,
      description: `${color} usa Sorry! e manda o advers\xE1rio ao Start.`
    };
    return { ok: true, state: next, effect };
  }
  return { ok: false, reason: "Jogada desconhecida." };
}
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
      return [];
  }
}
function backwardStepsForCard(card) {
  if (card.value === 4)
    return 4;
  if (card.value === 10)
    return 1;
  return null;
}
function getLegalMoves(state, seat = state.current) {
  if (state.phase !== "move" || !state.drawn || state.current !== seat)
    return [];
  const card = state.drawn;
  const candidates = [];
  const pawns = state.players[seat].pawns;
  if (card.value === 1 || card.value === 2) {
    for (let i = 0; i < pawns.length; i++) {
      if (pawns[i].state === "start")
        candidates.push({ type: "leaveStart", pawnId: i });
    }
  }
  const fwd = forwardStepsForCard(card);
  if (fwd.length > 0) {
    const steps = fwd[0];
    for (let i = 0; i < pawns.length; i++) {
      const s = pawns[i].state;
      if (s === "track" || s === "safe")
        candidates.push({ type: "forward", pawnId: i, steps });
    }
  }
  const back = backwardStepsForCard(card);
  if (back !== null) {
    for (let i = 0; i < pawns.length; i++) {
      if (pawns[i].state === "track")
        candidates.push({ type: "backward", pawnId: i, steps: back });
    }
  }
  if (card.value === 7) {
    const movable = [];
    for (let i = 0; i < pawns.length; i++) {
      const s = pawns[i].state;
      if (s === "track" || s === "safe")
        movable.push(i);
    }
    for (let x = 0; x < movable.length; x++) {
      for (let y = 0; y < movable.length; y++) {
        if (x === y)
          continue;
        for (let a = 1; a <= 6; a++) {
          const b = 7 - a;
          candidates.push({
            type: "split7",
            parts: [
              { pawnId: movable[x], steps: a },
              { pawnId: movable[y], steps: b }
            ]
          });
        }
      }
    }
  }
  if (card.value === 11) {
    for (let i = 0; i < pawns.length; i++) {
      if (pawns[i].state !== "track")
        continue;
      for (let os = 0; os < state.players.length; os++) {
        if (os === seat)
          continue;
        const opp = state.players[os].pawns;
        for (let j = 0; j < opp.length; j++) {
          if (opp[j].state === "track") {
            candidates.push({ type: "swap11", pawnId: i, target: { seat: os, pawnId: j } });
          }
        }
      }
    }
  }
  if (card.value === "sorry") {
    for (let i = 0; i < pawns.length; i++) {
      if (pawns[i].state !== "start")
        continue;
      for (let os = 0; os < state.players.length; os++) {
        if (os === seat)
          continue;
        const opp = state.players[os].pawns;
        for (let j = 0; j < opp.length; j++) {
          if (opp[j].state === "track") {
            candidates.push({ type: "sorry", pawnId: i, target: { seat: os, pawnId: j } });
          }
        }
      }
    }
  }
  const legal = [];
  const seen = /* @__PURE__ */ new Set();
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
function drawCard(state) {
  if (state.phase !== "draw")
    return state;
  const next = clone(state);
  if (next.deck.length === 0) {
    const { items, state: rngState } = shuffle(next.discard, next.rngState);
    next.deck = items;
    next.discard = [];
    next.rngState = rngState;
    next.log.push("Baralho reembaralhado a partir do descarte.");
  }
  const card = next.deck.pop() ?? null;
  next.drawn = card;
  next.phase = "move";
  next.lastEffect = null;
  if (card) {
    next.log.push(`${next.players[next.current].color} comprou ${labelOf(card)}.`);
  }
  return next;
}
function labelOf(card) {
  return card.value === "sorry" ? "Sorry!" : `${card.value}`;
}
function hasWon(state, seat) {
  return state.players[seat].pawns.every((p) => p.state === "home");
}
function skipTurn(state) {
  if (state.phase === "finished")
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
  next.phase = "draw";
  return next;
}
function mustPass(state) {
  if (state.phase !== "move" || !state.drawn)
    return false;
  return getLegalMoves(state).length === 0;
}
function applyMove(state, move) {
  if (state.phase !== "move" || !state.drawn) {
    return { ok: false, reason: "N\xE3o \xE9 hora de jogar." };
  }
  const seat = state.current;
  const card = state.drawn;
  if (move.type === "pass") {
    if (!mustPass(state)) {
      return { ok: false, reason: "H\xE1 jogada legal: n\xE3o pode passar." };
    }
    const next2 = clone(state);
    next2.discard.push(card);
    next2.drawn = null;
    next2.pendingExtraDraw = false;
    next2.lastEffect = null;
    next2.log.push(`${next2.players[seat].color} n\xE3o tinha jogada e passou.`);
    next2.current = (seat + 1) % next2.players.length;
    next2.phase = "draw";
    return { ok: true, state: next2, effect: { moved: [], bumped: [], slid: false, description: "Passou a vez." } };
  }
  const res = resolveMove(state, move);
  if (!res.ok)
    return res;
  const next = res.state;
  next.discard.push(card);
  next.drawn = null;
  next.lastEffect = res.effect;
  next.log.push(res.effect.description);
  if (hasWon(next, seat)) {
    next.phase = "finished";
    next.winner = seat;
    next.pendingExtraDraw = false;
    next.log.push(`${next.players[seat].color} venceu! \u{1F389}`);
    return { ok: true, state: next, effect: res.effect };
  }
  if (card.value === 2) {
    next.pendingExtraDraw = true;
    next.phase = "draw";
    next.log.push(`${next.players[seat].color} jogou um 2 e compra de novo.`);
    return { ok: true, state: next, effect: res.effect };
  }
  next.pendingExtraDraw = false;
  next.current = (seat + 1) % next.players.length;
  next.phase = "draw";
  return { ok: true, state: next, effect: res.effect };
}
function toClientState(state) {
  const { deck, rngState: _rng, discard, ...rest } = state;
  return {
    ...rest,
    discard,
    deckCount: deck.length,
    discardCount: discard.length
  };
}

// supabase/functions/game/index.ts
var CHARACTER_SIDE = { samurai: 0, kitsune: 1, oni: 2, daruma: 3 };
var CHARACTERS = Object.keys(CHARACTER_SIDE);
var corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};
function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...corsHeaders }
  });
}
var ok = (data) => json({ ok: true, data });
var err = (message, status = 400) => json({ ok: false, error: message }, status);
var SUPABASE_URL = Deno.env.get("SUPABASE_URL");
var ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY");
var SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
var admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
function genCodePart() {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  let s = "";
  for (let i = 0; i < 4; i++) s += alphabet[Math.floor(Math.random() * alphabet.length)];
  return s;
}
async function usernames(ids) {
  const unique = [...new Set(ids.filter(Boolean))];
  if (unique.length === 0) return {};
  const { data } = await admin.from("profiles").select("id, username").in("id", unique);
  const map = {};
  for (const r of data ?? []) map[r.id] = r.username;
  return map;
}
async function roomInfo(room) {
  const seats = room.seats ?? [];
  const names = await usernames(seats.map((s) => s.userId));
  return {
    id: room.id,
    code: room.code,
    name: room.name,
    status: room.status,
    capacity: room.capacity,
    creatorId: room.creator_id,
    seats: seats.map((s, i) => ({
      seat: i,
      userId: s.userId,
      username: names[s.userId] ?? null,
      character: s.character,
      side: s.character ? CHARACTER_SIDE[s.character] ?? null : null,
      connected: false,
      // presença é resolvida no cliente (Realtime Presence)
      isCreator: s.userId === room.creator_id
    }))
  };
}
async function loadRoom(id) {
  const { data } = await admin.from("rooms").select("*").eq("id", id).maybeSingle();
  return data;
}
async function loadFull(roomId) {
  const { data } = await admin.from("room_secrets").select("full_state").eq("room_id", roomId).maybeSingle();
  return data?.full_state ?? null;
}
async function saveState(roomId, state) {
  const status = state.phase === "finished" ? "finished" : "playing";
  await admin.from("rooms").update({ client_state: toClientState(state), status, updated_at: (/* @__PURE__ */ new Date()).toISOString() }).eq("id", roomId);
  await admin.from("room_secrets").upsert({ room_id: roomId, full_state: state });
}
function seatOf(room, userId) {
  const seats = room.seats ?? [];
  return seats.findIndex((s) => s.userId === userId);
}
async function touchRoom(roomId, patch) {
  await admin.from("rooms").update({ ...patch, updated_at: (/* @__PURE__ */ new Date()).toISOString() }).eq("id", roomId);
}
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const jwt = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
    const userClient = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: `Bearer ${jwt}` } },
      auth: { persistSession: false }
    });
    const {
      data: { user }
    } = await userClient.auth.getUser();
    if (!user) return err("N\xE3o autenticado.", 401);
    const uid = user.id;
    const body = await req.json().catch(() => ({}));
    const action = body.action;
    switch (action) {
      // ───── Salas ─────
      case "createRoom": {
        const cap = Math.min(4, Math.max(2, Math.floor(body.capacity ?? 2)));
        let code = genCodePart();
        for (let i = 0; i < 5; i++) {
          const { data: data2 } = await admin.from("rooms").select("id").eq("code", code).maybeSingle();
          if (!data2) break;
          code = genCodePart();
        }
        const { data, error } = await admin.from("rooms").insert({
          code,
          name: body.name?.trim() || "Sala do Gomen",
          status: "waiting",
          capacity: cap,
          creator_id: uid,
          seats: [{ userId: uid, character: null }]
        }).select("*").single();
        if (error) return err(error.message);
        return ok(await roomInfo(data));
      }
      case "joinRoom": {
        const { data: room } = await admin.from("rooms").select("*").eq("code", String(body.code ?? "").toUpperCase().trim()).maybeSingle();
        if (!room) return err("Sala n\xE3o encontrada.");
        const seats = room.seats ?? [];
        if (!seats.some((s) => s.userId === uid)) {
          if (room.status !== "waiting") return err("A partida j\xE1 come\xE7ou.");
          if (seats.length >= room.capacity) return err("A sala j\xE1 est\xE1 cheia.");
          seats.push({ userId: uid, character: null });
          await touchRoom(room.id, { seats });
          room.seats = seats;
        }
        return ok(await roomInfo(room));
      }
      case "leaveRoom": {
        const room = await loadRoom(body.roomId);
        if (!room) return err("Sala n\xE3o encontrada.");
        if (room.status === "waiting") {
          const seats = room.seats.filter((s) => s.userId !== uid);
          await touchRoom(room.id, { seats });
          room.seats = seats;
        }
        return ok(await roomInfo(room));
      }
      case "deleteRoom": {
        const room = await loadRoom(body.roomId);
        if (!room) return ok(null);
        if (room.creator_id !== uid) return err("S\xF3 quem criou a sala pode apag\xE1-la.");
        await admin.from("rooms").delete().eq("id", room.id);
        return ok(null);
      }
      case "pickCharacter": {
        const room = await loadRoom(body.roomId);
        if (!room) return err("Sala n\xE3o encontrada.");
        if (room.status !== "waiting") return err("A partida j\xE1 come\xE7ou.");
        const ch = body.character;
        if (!CHARACTERS.includes(ch)) return err("Personagem inv\xE1lido.");
        const seats = room.seats;
        const mine = seats.findIndex((s) => s.userId === uid);
        if (mine === -1) return err("Voc\xEA n\xE3o est\xE1 nesta sala.");
        if (seats.some((s, i) => i !== mine && s.character === ch))
          return err("Esse personagem j\xE1 foi escolhido.");
        for (let i = 0; i < mine; i++)
          if (!seats[i].character) return err("Aguarde os jogadores anteriores escolherem.");
        seats[mine].character = ch;
        await touchRoom(room.id, { seats });
        return ok(await roomInfo(room));
      }
      case "startGame": {
        const room = await loadRoom(body.roomId);
        if (!room) return err("Sala n\xE3o encontrada.");
        if (seatOf(room, uid) === -1) return err("Voc\xEA n\xE3o est\xE1 nesta sala.");
        if (room.status === "playing") return ok(await roomInfo(room));
        const seats = room.seats;
        if (seats.length < 2) return err("S\xE3o necess\xE1rios pelo menos 2 jogadores.");
        if (seats.length < room.capacity) return err("Faltam jogadores para come\xE7ar.");
        if (seats.some((s) => !s.character)) return err("Todos precisam escolher um personagem.");
        const state = createGame({
          roomId: room.id,
          seats: seats.map((s) => ({
            color: s.character,
            side: CHARACTER_SIDE[s.character],
            userId: s.userId
          }))
        });
        await saveState(room.id, state);
        const fresh = await loadRoom(room.id);
        return ok(await roomInfo(fresh));
      }
      // ───── Jogo ─────
      case "draw":
      case "move":
      case "skipAfk": {
        const room = await loadRoom(body.roomId);
        if (!room) return err("Sala n\xE3o encontrada.");
        const seat = seatOf(room, uid);
        if (seat === -1) return err("Voc\xEA n\xE3o \xE9 jogador desta sala.");
        const state = await loadFull(room.id);
        if (!state || state.phase === "finished") return err("A partida n\xE3o est\xE1 em andamento.");
        if (action === "draw") {
          if (state.current !== seat) return err("N\xE3o \xE9 a sua vez.");
          if (state.phase !== "draw") return err("N\xE3o \xE9 hora de comprar.");
          await saveState(room.id, drawCard(state));
        } else if (action === "move") {
          if (state.current !== seat) return err("N\xE3o \xE9 a sua vez.");
          if (state.phase !== "move") return err("Compre uma carta primeiro.");
          const res = applyMove(state, body.move);
          if (!res.ok) return err(res.reason);
          await saveState(room.id, res.state);
        } else {
          if (state.current === seat) return err("\xC9 a sua vez \u2014 jogue voc\xEA mesmo.");
          await saveState(room.id, skipTurn(state));
        }
        return ok(null);
      }
      default:
        return err("A\xE7\xE3o desconhecida.");
    }
  } catch (e) {
    return err(`Erro interno: ${e.message}`, 500);
  }
});
