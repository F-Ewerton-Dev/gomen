// Efeitos sonoros sintetizados (Web Audio) — sem arquivos de áudio.
// O AudioContext só inicia após um gesto do usuário (política dos navegadores).

let ctx: AudioContext | null = null;
let muted = false;
try {
  muted = localStorage.getItem('gomen_muted') === '1';
} catch {
  /* ignore */
}

type Win = typeof window & { webkitAudioContext?: typeof AudioContext };

function rawCtx(): AudioContext | null {
  if (!ctx) {
    try {
      const Ctor = window.AudioContext ?? (window as Win).webkitAudioContext;
      if (!Ctor) return null;
      ctx = new Ctor();
    } catch {
      return null;
    }
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => undefined);
  return ctx;
}

function getCtx(): AudioContext | null {
  return muted ? null : rawCtx();
}

function blip(freq: number, dur: number, type: OscillatorType = 'sine', vol = 0.12, delay = 0): void {
  const c = getCtx();
  if (!c) return;
  const t0 = c.currentTime + delay;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(c.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

export function playDraw(): void {
  blip(330, 0.07, 'sine', 0.1);
  blip(495, 0.09, 'sine', 0.09, 0.06);
}

export function playMove(): void {
  blip(440, 0.08, 'triangle', 0.11);
}

export function playBump(): void {
  blip(170, 0.14, 'sawtooth', 0.13);
}

export function playWin(): void {
  [523, 659, 784, 1047].forEach((f, i) => blip(f, 0.2, 'triangle', 0.13, i * 0.12));
}

export function playClick(): void {
  blip(600, 0.04, 'square', 0.06);
}

/** "Whoosh" descendente do escorregador. */
export function playSlide(): void {
  const c = getCtx();
  if (!c) return;
  const t0 = c.currentTime;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(880, t0);
  osc.frequency.exponentialRampToValueAtTime(220, t0 + 0.5);
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(0.14, t0 + 0.03);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.55);
  osc.connect(gain).connect(c.destination);
  osc.start(t0);
  osc.stop(t0 + 0.6);
}

// ───────── Música de fundo (loop pentatônico suave) ─────────
let musicOn = false;
try {
  musicOn = localStorage.getItem('gomen_music') === '1';
} catch {
  /* ignore */
}
let musicTimer: ReturnType<typeof setInterval> | null = null;
let step = 0;
// Escala pentatônica (clima japonês), em duas oitavas.
const SCALE = [220.0, 246.94, 293.66, 329.63, 392.0, 440.0, 493.88, 587.33];
const PATTERN = [0, 2, 4, 3, 5, 4, 2, 1, 0, 3, 5, 6];

function musicNote(freq: number, dur: number, vol: number): void {
  const c = rawCtx();
  if (!c) return;
  const t0 = c.currentTime;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = 'sine';
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.08);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(c.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function tick(): void {
  const idx = PATTERN[step % PATTERN.length]!;
  musicNote(SCALE[idx]!, 1.6, 0.045);
  // uma nota grave de acompanhamento a cada 4 passos
  if (step % 4 === 0) musicNote(SCALE[0]! / 2, 2.2, 0.03);
  step++;
}

export function isMusicOn(): boolean {
  return musicOn;
}

export function setMusicOn(on: boolean): void {
  musicOn = on;
  try {
    localStorage.setItem('gomen_music', on ? '1' : '0');
  } catch {
    /* ignore */
  }
  if (on) {
    rawCtx(); // destrava o contexto no clique
    if (!musicTimer) {
      tick();
      musicTimer = setInterval(tick, 650);
    }
  } else if (musicTimer) {
    clearInterval(musicTimer);
    musicTimer = null;
  }
}

export function isMuted(): boolean {
  return muted;
}

export function setMuted(m: boolean): void {
  muted = m;
  try {
    localStorage.setItem('gomen_muted', m ? '1' : '0');
  } catch {
    /* ignore */
  }
  if (!m) getCtx(); // destrava o contexto no clique de ativar
}
