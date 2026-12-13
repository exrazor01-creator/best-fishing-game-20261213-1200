// Seeded randomness for Ember Tide.
//
// One mulberry32 stream drives weather turns, bite timing, species rolls
// and particle jitter, so a ?seed= in the URL replays the same day. The
// renderer keeps its own decorative stream (see paint.js) so that drawing
// a cloud can never change what bites the hook.

let state = 1;

export function seedRng(n) {
  state = (Number.isFinite(n) ? Math.floor(Math.abs(n)) : 1) >>> 0;
  if (state === 0) state = 0x9e3779b9;
  // Warm the stream up: mulberry32's first outputs cluster for small seeds.
  for (let i = 0; i < 8; i++) nextFloat();
}

export function nextFloat() {
  state = (state + 0x6d2b79f5) >>> 0;
  let t = state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function range(lo, hi) {
  return lo + nextFloat() * (hi - lo);
}

export function intRange(lo, hi) {
  return lo + Math.floor(nextFloat() * (hi - lo + 1));
}

export function chance(p) {
  return nextFloat() < p;
}

export function pick(list) {
  return list[Math.floor(nextFloat() * list.length)];
}

// Weighted choice over [{weight, ...}] rows; returns the chosen row.
export function pickWeighted(rows) {
  let total = 0;
  for (const row of rows) total += Math.max(0, row.weight);
  if (total <= 0) return rows[0];
  let roll = nextFloat() * total;
  for (const row of rows) {
    roll -= Math.max(0, row.weight);
    if (roll <= 0) return row;
  }
  return rows[rows.length - 1];
}

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;
// Frame-rate independent approach toward a target (for rod bend, camera-ish
// easing of the bobber, HUD numbers that count up).
export const damp = (a, b, rate, dt) => lerp(a, b, 1 - Math.exp(-rate * dt));
