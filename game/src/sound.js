// Synthesised sound for Ember Tide — no audio files, everything is
// oscillators and filtered noise built on the first user gesture (the
// browser will not let an AudioContext sing before one).
//
// The mix is deliberately quiet and warm: a looping wash of waves under
// everything, gulls now and then, and short wooden/glassy cues for the
// cast, the nibble tease, the golden bite, reel clicks that speed up with
// tension, and a catch arpeggio that climbs with rarity.

let ctx = null;
let master = null;
let muted = false;
let gullTimer = 6;

function ensure() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return true;
  }
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);
    startWaves();
    return true;
  } catch {
    return false;
  }
}

export function unlockAudio() {
  ensure();
}

export function setMuted(on) {
  muted = on;
  if (master) master.gain.linearRampToValueAtTime(on ? 0 : 0.5, ctx.currentTime + 0.15);
  return muted;
}
export const isMuted = () => muted;

// A slow-breathing noise wash: brown-ish noise through a lowpass whose
// cutoff and gain ride two out-of-phase LFOs, like swell against posts.
function startWaves() {
  const len = ctx.sampleRate * 3;
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    last = (last + 0.02 * white) / 1.02;
    data[i] = last * 3.2;
  }
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 420;
  const gain = ctx.createGain();
  gain.gain.value = 0.16;
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.09;
  const lfoGain = ctx.createGain();
  lfoGain.gain.value = 0.07;
  lfo.connect(lfoGain).connect(gain.gain);
  const lfo2 = ctx.createOscillator();
  lfo2.frequency.value = 0.061;
  const lfo2Gain = ctx.createGain();
  lfo2Gain.gain.value = 170;
  lfo2.connect(lfo2Gain).connect(filter.frequency);
  src.connect(filter).connect(gain).connect(master);
  src.start();
  lfo.start();
  lfo2.start();
}

function tone(freq, dur, { type = 'sine', gain = 0.2, slideTo = null, delay = 0 } = {}) {
  if (!ensure()) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function noiseBurst(dur, { freq = 900, gain = 0.2, q = 0.8, delay = 0, type = 'bandpass' } = {}) {
  if (!ensure()) return;
  const t0 = ctx.currentTime + delay;
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = freq;
  filter.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter).connect(g).connect(master);
  src.start(t0);
}

// Called from the main loop so gulls can wander through the soundscape.
export function audioTick(dt, playing) {
  if (!ctx || muted || !playing) return;
  gullTimer -= dt;
  if (gullTimer <= 0) {
    gullTimer = 9 + Math.random() * 16;
    const base = 1250 + Math.random() * 350;
    tone(base, 0.28, { type: 'sine', gain: 0.035, slideTo: base * 0.72 });
    tone(base * 1.04, 0.22, { type: 'sine', gain: 0.028, slideTo: base * 0.8, delay: 0.34 });
  }
}

export const sfx = {
  cast() {
    noiseBurst(0.32, { freq: 1400, gain: 0.1, q: 1.6 });
    tone(520, 0.3, { type: 'sine', gain: 0.03, slideTo: 980 });
  },
  plop(perfect) {
    tone(perfect ? 340 : 260, 0.16, { type: 'sine', gain: 0.16, slideTo: 90 });
    noiseBurst(0.12, { freq: 700, gain: 0.08, type: 'lowpass' });
    if (perfect) tone(1180, 0.22, { type: 'triangle', gain: 0.08, delay: 0.05 });
  },
  nibble() {
    tone(740, 0.07, { type: 'triangle', gain: 0.07 });
  },
  bite() {
    tone(1560, 0.14, { type: 'triangle', gain: 0.16 });
    tone(2090, 0.2, { type: 'triangle', gain: 0.13, delay: 0.07 });
    noiseBurst(0.14, { freq: 1100, gain: 0.1 });
  },
  hook() {
    tone(300, 0.12, { type: 'square', gain: 0.05, slideTo: 620 });
    noiseBurst(0.18, { freq: 900, gain: 0.12 });
  },
  reelClick(tension) {
    noiseBurst(0.03, { freq: 1900 + tension * 14, gain: 0.05, q: 4 });
  },
  creak() {
    tone(110 + Math.random() * 40, 0.16, { type: 'sawtooth', gain: 0.025, slideTo: 80 });
  },
  snap() {
    noiseBurst(0.1, { freq: 2600, gain: 0.2, q: 2 });
    tone(880, 0.3, { type: 'sine', gain: 0.08, slideTo: 220, delay: 0.03 });
  },
  escape() {
    noiseBurst(0.4, { freq: 600, gain: 0.14, type: 'lowpass' });
    tone(420, 0.4, { type: 'sine', gain: 0.07, slideTo: 160 });
  },
  splash(big) {
    noiseBurst(big ? 0.5 : 0.28, { freq: 800, gain: big ? 0.2 : 0.12, type: 'lowpass' });
  },
  caught(rarity) {
    const scale = [523, 587, 659, 784, 880, 1046, 1174, 1318];
    const notes = 3 + rarity;
    for (let i = 0; i < notes; i++) {
      tone(scale[Math.min(i, scale.length - 1)], 0.34, { type: 'triangle', gain: 0.13, delay: i * 0.09 });
    }
    noiseBurst(0.35, { freq: 750, gain: 0.12, type: 'lowpass' });
  },
  coin() {
    tone(1320, 0.09, { type: 'square', gain: 0.045 });
    tone(1760, 0.16, { type: 'square', gain: 0.045, delay: 0.07 });
  },
  errand() {
    tone(784, 0.16, { type: 'triangle', gain: 0.11 });
    tone(1046, 0.24, { type: 'triangle', gain: 0.11, delay: 0.1 });
  },
  denied() {
    tone(190, 0.18, { type: 'square', gain: 0.06, slideTo: 150 });
  },
  ui() {
    tone(660, 0.06, { type: 'triangle', gain: 0.05 });
  },
  dayEnd(grade) {
    const base = grade === 'S' || grade === 'A' ? 659 : 523;
    [0, 4, 7, 12].forEach((semi, i) =>
      tone(base * Math.pow(2, semi / 12), 0.5, { type: 'triangle', gain: 0.1, delay: i * 0.16 }));
  },
};
