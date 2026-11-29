// PRNG determinístico (mulberry32) com estado serializável.
// Guardamos apenas um número (rngState); cada avanço é puro.

export interface RngStep {
  value: number; // [0, 1)
  state: number;
}

export function nextRandom(state: number): RngStep {
  const a = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, state: a };
}

/** Embaralha (Fisher-Yates) de forma determinística; devolve novo array e novo estado. */
export function shuffle<T>(items: readonly T[], state: number): { items: T[]; state: number } {
  const arr = items.slice();
  let s = state;
  for (let i = arr.length - 1; i > 0; i--) {
    const step = nextRandom(s);
    s = step.state;
    const j = Math.floor(step.value * (i + 1));
    const tmp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = tmp;
  }
  return { items: arr, state: s };
}
