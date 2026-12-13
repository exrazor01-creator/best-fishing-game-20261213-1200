// Static tables for Ember Tide — Lantern Pier.
//
// Everything the balance hangs on lives here: the three casting zones, the
// ten species and where they swim, baits, shop gear, weather moods and the
// daily errand pool. state.js reads these tables; paint.js reads the art
// fields (body/belly/fin colours, pattern, shape) so a fish on the line,
// in the catch card and in the journal is drawn from one description.

export const VIEW = { w: 1280, h: 720, horizon: 332, deckY: 468, fisherX: 352 };

// Casting zones left to right. `dist` is how far a hooked fish starts from
// the pier in fight units; `y` is where its bobber floats on screen.
export const ZONES = [
  { id: 'shallows', name: 'The Shallows', x0: 500, x1: 716, y: 528, dist: 52, tint: '#7fd4c1' },
  { id: 'reef', name: 'Lantern Reef', x0: 724, x1: 956, y: 556, dist: 78, tint: '#f2c14e' },
  { id: 'deep', name: 'The Ember Deep', x0: 964, x1: 1246, y: 586, dist: 102, tint: '#ef7d54' },
];

export function zoneAt(x) {
  for (const z of ZONES) if (x >= z.x0 && x <= z.x1) return z;
  return x < ZONES[0].x0 ? ZONES[0] : ZONES[ZONES.length - 1];
}

// pattern: how the fish fights (see state.js fightPattern).
// shape:   body silhouette paint.js draws (round/long/flat/huge).
// zones:   base encounter weight per zone id; 0 = never swims there.
export const SPECIES = [
  { id: 'sprat', name: 'Copper Sprat', rarity: 1, kg: [0.1, 0.55], price: 20, pattern: 'calm',
    shape: 'round', marks: 'plain', body: '#c97b4a', belly: '#f3d9b8', fin: '#8a4f2a',
    zones: { shallows: 46, reef: 14, deep: 0 }, stamina: 26,
    note: 'Bright as a dropped coin. The pier cats know its name.' },
  { id: 'minnow', name: 'Lantern Minnow', rarity: 1, kg: [0.15, 0.7], price: 26, pattern: 'dart',
    shape: 'round', marks: 'glow', body: '#5d8f7b', belly: '#ffe9a8', fin: '#33544a',
    zones: { shallows: 34, reef: 26, deep: 4 }, stamina: 30,
    note: 'Its belly lights when the pier lanterns do.' },
  { id: 'perch', name: 'Brine Perch', rarity: 2, kg: [0.5, 1.7], price: 36, pattern: 'calm',
    shape: 'round', marks: 'stripes', body: '#4f7fa8', belly: '#d7e8f2', fin: '#2e4d68',
    zones: { shallows: 22, reef: 30, deep: 8 }, stamina: 44,
    note: 'Stripes like tide lines on a harbour wall.' },
  { id: 'darter', name: 'Coral Darter', rarity: 2, kg: [0.4, 1.3], price: 48, pattern: 'dart',
    shape: 'long', marks: 'spots', body: '#e2703a', belly: '#ffd9a0', fin: '#a63d1e',
    zones: { shallows: 6, reef: 34, deep: 10 }, stamina: 48,
    note: 'Lives in the reef shadow and bolts like a struck match.' },
  { id: 'bream', name: 'Gilded Bream', rarity: 3, kg: [1.0, 3.2], price: 60, pattern: 'bull',
    shape: 'round', marks: 'plain', body: '#d9a441', belly: '#f7e3ae', fin: '#9c6f22',
    zones: { shallows: 2, reef: 20, deep: 18 }, stamina: 72,
    note: 'Slow, heavy, and worth the argument it puts up.' },
  { id: 'eel', name: 'Velvet Eel', rarity: 3, kg: [0.8, 2.6], price: 70, pattern: 'zigzag',
    shape: 'long', marks: 'plain', body: '#4a3b63', belly: '#9a86c4', fin: '#2c2140',
    zones: { shallows: 0, reef: 16, deep: 20 }, stamina: 78,
    note: 'It does not pull so much as tie the line in knots.' },
  { id: 'koi', name: 'Aurora Koi', rarity: 4, kg: [1.5, 4.2], price: 98, pattern: 'zigzag',
    shape: 'round', marks: 'spots', body: '#e8e3f2', belly: '#ffffff', fin: '#7fd4c1',
    zones: { shallows: 0, reef: 9, deep: 13 }, stamina: 96,
    note: 'Teal and violet ribbons over pearl. Dusk is its hour.' },
  { id: 'tuna', name: 'Stormfin Tuna', rarity: 4, kg: [3.0, 8.5], price: 84, pattern: 'bull',
    shape: 'long', marks: 'stripes', body: '#33566e', belly: '#cfe3ee', fin: '#f2c14e',
    zones: { shallows: 0, reef: 4, deep: 17 }, stamina: 122,
    note: 'A weather system with fins. Hold on, then let it run.' },
  { id: 'ray', name: 'Moonmoth Ray', rarity: 5, kg: [4.0, 10.5], price: 132, pattern: 'royal',
    shape: 'flat', marks: 'glow', body: '#6b7fae', belly: '#e6ecfa', fin: '#42557e',
    zones: { shallows: 0, reef: 0, deep: 7 }, stamina: 140,
    note: 'It flies underwater, slow as a held breath.' },
  { id: 'leviathan', name: 'Old Ember Leviathan', rarity: 5, kg: [8.0, 19.0], price: 175, pattern: 'royal',
    shape: 'huge', marks: 'glow', body: '#7a3324', belly: '#f2a65a', fin: '#4a1e14',
    zones: { shallows: 0, reef: 0, deep: 4.5 }, stamina: 175,
    note: 'The deep keeps one ember lit. This is why.' },
];

export const speciesById = (id) => SPECIES.find((s) => s.id === id);

// Baits bend the species table: `rare` multiplies encounter weight by
// rarity^rare, `bite` scales how soon the golden window arrives, `size`
// nudges the weight roll. Worm is free and endless so a broke day still
// fishes; the rest are stocked from the shop.
export const BAITS = [
  { id: 'worm', name: 'Pier Worm', rare: 0, bite: 1.0, size: 0, pack: 0, price: 0, colour: '#b5654d' },
  { id: 'shrimp', name: 'Brine Shrimp', rare: 0.55, bite: 0.86, size: 0.06, pack: 5, price: 40, colour: '#f0a58a' },
  { id: 'glow', name: 'Glow Moth', rare: 1.05, bite: 0.78, size: 0.12, pack: 5, price: 95, colour: '#ffe9a8' },
  { id: 'royal', name: 'Royal Ember Roe', rare: 1.6, bite: 0.7, size: 0.2, pack: 5, price: 190, colour: '#ef7d54' },
];

// Shop gear, four tiers each (tier 0 is what you start with). Prices are
// per step up. Effects are read in state.js where they bite:
//   rod     wider bite window, faster reel
//   line    tension climbs slower, sweet zone a touch wider
//   cooler  every catch sells for more
//   lantern dusk rarity bonus and a bigger pool of lantern light
export const GEAR = [
  { id: 'rod', name: 'Rod', tiers: ['Driftwood Rod', 'Cane Rod', 'Lanternwood Rod', 'Emberglass Rod'], prices: [160, 380, 760] },
  { id: 'line', name: 'Line', tiers: ['Twine Line', 'Braided Line', 'Silksteel Line', 'Moonthread Line'], prices: [140, 340, 700] },
  { id: 'cooler', name: 'Cooler', tiers: ['Wicker Basket', 'Tin Cooler', 'Icebox', 'Emberchill Chest'], prices: [150, 360, 720] },
  { id: 'lantern', name: 'Lantern', tiers: ['Candle Jar', 'Oil Lantern', 'Storm Lantern', 'Aurora Lantern'], prices: [130, 320, 680] },
];

// Weather moods. bite: wait-time scale (lower = sooner). rare: encounter
// tilt toward high rarity. pull: fight strength scale. rain/fog drive
// paint.js; label is what the HUD shows.
export const WEATHERS = [
  { id: 'calm', name: 'Calm', bite: 1.0, rare: 0, pull: 1.0, rain: 0, fog: 0 },
  { id: 'breeze', name: 'Sea Breeze', bite: 0.9, rare: 0.15, pull: 1.0, rain: 0, fog: 0 },
  { id: 'overcast', name: 'Overcast', bite: 0.84, rare: 0.3, pull: 1.02, rain: 0, fog: 0.25 },
  { id: 'rain', name: 'Warm Rain', bite: 0.76, rare: 0.45, pull: 1.06, rain: 1, fog: 0.15 },
  { id: 'fog', name: 'Ember Fog', bite: 0.95, rare: 0.65, pull: 1.0, rain: 0, fog: 0.8 },
];

// The fishing day: 06:00 to 19:30, one game hour per 17 real seconds, so
// a full day is a coffee-length session and dusk always feels earned.
export const DAY = { startMin: 360, endMin: 1170, secPerHour: 17, duskMin: 1050 };

// Daily errands from the pier noticeboard. `kind` keys into state.js
// progress counters; target/reward are rolled per day within the ranges.
export const ERRAND_KINDS = [
  { kind: 'catches', label: (n) => `Land ${n} fish today`, targets: [4, 6, 8], reward: [60, 90, 130] },
  { kind: 'worth', label: (n) => `Catch ${n}c worth of fish`, targets: [250, 450, 700], reward: [70, 110, 160] },
  { kind: 'rare', label: (n) => `Land ${n} fish of rarity 3+`, targets: [1, 2, 3], reward: [90, 150, 220] },
  { kind: 'perfect', label: (n) => `Make ${n} perfect casts`, targets: [2, 3, 5], reward: [50, 80, 120] },
  { kind: 'deep', label: (n) => `Land ${n} fish from the Ember Deep`, targets: [1, 2, 3], reward: [80, 130, 190] },
  { kind: 'heavy', label: (n) => `Land a fish over ${n} kg`, targets: [2, 4, 7], reward: [80, 140, 210] },
];

export const RARITY_STARS = ['', '★', '★★', '★★★', '★★★★', '★★★★★'];
export const RARITY_NAME = ['', 'Common', 'Uncommon', 'Rare', 'Epic', 'Legendary'];
