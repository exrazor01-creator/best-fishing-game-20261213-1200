// Game state and rules for Ember Tide — Lantern Pier.
//
// One plain object `G` holds the whole day; update(G, input, dt) advances
// it and paint.js only reads it. Phases:
//   title → aim ⇄ charge → flight → wait → bite → fight → card → aim …
// with shop/log/help/pause/dayEnd as overlays on top of aim.
// The fight is the heart: hold to reel (tension climbs, distance falls),
// release to bleed tension while the fish drags line back out. Tension in
// the sweet zone drains stamina fastest; leaning WITH the fish's drag
// bleeds tension, leaning against it spikes. Read the fish, don't mash.

import { BAITS, DAY, ERRAND_KINDS, GEAR, SPECIES, VIEW, WEATHERS, ZONES, zoneAt } from './tables.js';
import { chance, clamp, intRange, pick, pickWeighted, range, seedRng } from './rng.js';
import { sfx } from './sound.js';

export const SWEET = { lo: 34, hi: 76 }; // tension sweet zone, before line tier widens it
export const GOLD = { lo: 68, hi: 84 }; // charge power that lands exactly on the aim point

export function newGame(seed) {
  seedRng(seed);
  const G = {
    seed,
    phase: 'title', // title | aim | charge | flight | wait | bite | fight | card | dayEnd
    overlay: null, // null | shop | log | help | pause
    time: 0, // seconds since boot, drives animation
    day: 1,
    clockMin: DAY.startMin,
    weather: WEATHERS[0],
    weatherTimer: range(120, 200),
    coins: 120,
    aimX: 840,
    power: 0,
    powerDir: 1,
    bobber: null, // {x, y, vx, vy, zone, perfect, dip}
    waitTimer: 0,
    nibblesLeft: 0,
    nibbleTimer: 0,
    biteTimer: 0,
    biteWindow: 0.85,
    hooked: null, // the fish on the line, see rollFish
    fight: null, // {dist, tension, stamina, phaseT, lean, pull, surge, jumpT, clickT}
    baitIndex: 0,
    baitStock: { worm: Infinity, shrimp: 3, glow: 1, royal: 0 },
    gear: { rod: 0, line: 0, cooler: 0, lantern: 0 },
    shopRow: 0,
    catchesToday: [],
    worthToday: 0,
    journal: {}, // speciesId -> {count, bestKg}
    errands: [],
    stats: { perfect: 0, casts: 0, snapped: 0, escaped: 0, missed: 0 },
    message: null, // {text, tone, until}
    floaters: [], // {x, y, text, colour, age}
    particles: [], // {x, y, vx, vy, age, life, size, colour, grav}
    ripples: [], // {x, y, age, size}
    lastCatch: null,
    grade: null,
    frozen: false, // screenshot scenes: logic holds still, paint still draws
    rodBend: 0,
    shake: 0,
  };
  rollErrands(G);
  return G;
}

export const bait = (G) => BAITS[G.baitIndex];
export const isDusk = (G) => G.clockMin >= DAY.duskMin;
export const sweetZone = (G) => ({ lo: SWEET.lo - G.gear.line * 2, hi: SWEET.hi + G.gear.line * 2 });

export function say(G, text, tone = 'info', seconds = 2.6) {
  G.message = { text, tone, until: G.time + seconds };
}

export function floater(G, x, y, text, colour = '#ffe9a8') {
  G.floaters.push({ x, y, text, colour, age: 0 });
}

export function splash(G, x, y, n = 16, colour = '#dff4f7') {
  for (let i = 0; i < n; i++) {
    G.particles.push({
      x, y, vx: range(-90, 90), vy: range(-190, -40),
      age: 0, life: range(0.35, 0.8), size: range(1.5, 3.6), colour, grav: 520,
    });
  }
  G.ripples.push({ x, y: y + 4, age: 0, size: 8 });
}

function rollErrands(G) {
  const kinds = [...ERRAND_KINDS];
  G.errands = [];
  for (let i = 0; i < 3 && kinds.length; i++) {
    const kind = kinds.splice(Math.floor(range(0, kinds.length)), 1)[0];
    const step = intRange(0, 2);
    G.errands.push({
      kind: kind.kind, label: kind.label(kind.targets[step]),
      target: kind.targets[step], reward: kind.reward[step],
      progress: 0, done: false,
    });
  }
}

function errandProgress(G, kind, amount) {
  for (const e of G.errands) {
    if (e.done || e.kind !== kind) continue;
    e.progress = kind === 'heavy' ? Math.max(e.progress, amount) : e.progress + amount;
    if (e.progress >= e.target) {
      e.done = true;
      G.coins += e.reward;
      floater(G, 640, 150, `Errand done: ${e.label}  +${e.reward}c`, '#9fe8c0');
      say(G, `Noticeboard errand complete — +${e.reward} coins.`, 'good', 3.2);
      sfx.errand();
    }
  }
}

// --- casting ---------------------------------------------------------------

export function beginCharge(G) {
  if (G.phase !== 'aim' || G.overlay) return;
  G.phase = 'charge';
  G.power = 0;
  G.powerDir = 1;
}

export function releaseCast(G) {
  if (G.phase !== 'charge') return;
  const perfect = G.power >= GOLD.lo && G.power <= GOLD.hi;
  const centre = (GOLD.lo + GOLD.hi) / 2;
  const landX = clamp(G.aimX + (G.power - centre) * 4.4, 486, 1252);
  const zone = zoneAt(landX);
  const from = rodTip(G);
  const flight = 0.72;
  G.bobber = {
    x: from.x, y: from.y,
    vx: (landX - from.x) / flight,
    vy: (zone.y - from.y) / flight - 0.5 * 900 * flight,
    landX, zone, perfect, dip: 0, settled: false,
  };
  G.phase = 'flight';
  G.stats.casts++;
  if (perfect) {
    G.stats.perfect++;
    errandProgress(G, 'perfect', 1);
  }
  sfx.cast();
}

export function rodTip(G) {
  const bend = G.rodBend * 26;
  const lift = G.phase === 'charge' ? G.power * 0.35 : 0;
  return { x: VIEW.fisherX + 118 - bend * 0.4, y: VIEW.deckY - 168 - lift + bend };
}

// Where a cast at the current power would land — paint.js draws the arc.
export function predictedLanding(G) {
  const centre = (GOLD.lo + GOLD.hi) / 2;
  return clamp(G.aimX + (G.power - centre) * 4.4, 486, 1252);
}

function startWaiting(G) {
  const b = G.bobber;
  b.settled = true;
  b.x = b.landX;
  b.y = b.zone.y;
  G.phase = 'wait';
  const duskBonus = isDusk(G) ? 0.88 : 1;
  G.waitTimer = range(2.4, 5.6) * bait(G).bite * G.weather.bite * duskBonus;
  G.nibblesLeft = intRange(1, 3);
  G.nibbleTimer = G.waitTimer * range(0.3, 0.55);
  splash(G, b.x, b.y, b.perfect ? 22 : 14);
  sfx.plop(b.perfect);
  if (b.perfect) floater(G, b.x, b.y - 46, 'PERFECT CAST', '#ffd94d');
}

// --- what bites --------------------------------------------------------------

function rollFish(G) {
  const zone = G.bobber.zone;
  const b = bait(G);
  const rareTilt = b.rare + G.weather.rare
    + (isDusk(G) ? 0.35 + G.gear.lantern * 0.22 : 0)
    + (G.bobber.perfect ? 0.3 : 0);
  const rows = SPECIES
    .filter((s) => s.zones[zone.id] > 0)
    .map((s) => ({ species: s, weight: s.zones[zone.id] * Math.pow(s.rarity, rareTilt) }));
  const species = pickWeighted(rows).species;
  const sizeRoll = Math.pow(range(0, 1), 1.55 - b.size);
  const kg = species.kg[0] + (species.kg[1] - species.kg[0]) * clamp(sizeRoll, 0, 1);
  return { species, kg, zone };
}

function startBite(G) {
  G.hooked = rollFish(G);
  G.phase = 'bite';
  G.biteWindow = 0.85 + G.gear.rod * 0.08;
  G.biteTimer = G.biteWindow;
  G.bobber.dip = 1;
  splash(G, G.bobber.x, G.bobber.y, 18);
  sfx.bite();
}

export function hookAttempt(G) {
  if (G.phase === 'wait') {
    // Struck at a nibble: the fish spooks and the cast is wasted.
    say(G, 'Too eager — that was only a nibble. The fish spooked.', 'bad');
    G.stats.missed++;
    endCast(G);
    sfx.escape();
    return;
  }
  if (G.phase !== 'bite') return;
  const fish = G.hooked;
  const weightPull = clamp(fish.kg / 6, 0, 1.6);
  G.fight = {
    dist: fish.zone.dist + weightPull * 6,
    startDist: fish.zone.dist + weightPull * 6,
    tension: 22,
    stamina: fish.species.stamina * (0.8 + weightPull * 0.45),
    maxStamina: fish.species.stamina * (0.8 + weightPull * 0.45),
    phaseT: 0, lean: 0, pull: 1, surge: false, jumpT: 0, clickT: 0, creakT: 0,
  };
  G.phase = 'fight';
  splash(G, G.bobber.x, G.bobber.y, 26);
  sfx.hook();
  say(G, `Hooked! Something ${fish.species.rarity >= 4 ? 'heavy' : 'lively'} is on the line…`, 'good', 2.2);
}

function endCast(G) {
  G.bobber = null;
  G.hooked = null;
  G.fight = null;
  G.phase = 'aim';
}

// --- the fight ---------------------------------------------------------------

// Each pattern is a cycle of [seconds, pullMultiplier, lean] beats. Lean is
// the direction the fish drags (-1 left, +1 right); the player answers by
// holding A/D the same way to bleed tension.
const PATTERNS = {
  calm: [[2.6, 0.65, 0], [1.6, 1.0, 1], [2.2, 0.6, 0], [1.6, 1.0, -1]],
  dart: [[1.1, 0.5, 0], [0.7, 1.9, 1], [1.3, 0.55, 0], [0.7, 1.9, -1], [0.9, 1.2, 1]],
  bull: [[2.8, 1.55, 1], [1.4, 0.7, 0], [2.8, 1.55, -1], [1.2, 0.65, 0]],
  zigzag: [[1.0, 1.25, 1], [1.0, 1.25, -1], [0.8, 1.7, 1], [1.4, 0.6, 0], [0.8, 1.7, -1]],
  royal: [[1.6, 1.1, 1], [0.9, 2.1, -1], [1.8, 0.75, 0], [1.2, 1.6, 1], [0.9, 2.2, 1], [1.6, 0.7, -1]],
};

function patternBeat(fish, t) {
  const cycle = PATTERNS[fish.species.pattern];
  const total = cycle.reduce((sum, beat) => sum + beat[0], 0);
  let at = t % total;
  for (const beat of cycle) {
    if (at < beat[0]) return { pull: beat[1], lean: beat[2] };
    at -= beat[0];
  }
  return { pull: 1, lean: 0 };
}

function updateFight(G, input, dt) {
  const f = G.fight;
  const fish = G.hooked;
  f.phaseT += dt;
  const beat = patternBeat(fish, f.phaseT);
  const tired = f.stamina <= 0;
  f.pull = beat.pull * G.weather.pull * (tired ? 0.45 : 1);
  f.lean = beat.lean;
  f.surge = f.pull > 1.55 && !tired;
  if (f.surge && f.jumpT <= 0 && chance(dt * 0.9)) {
    f.jumpT = 0.62;
    const pos = fishScreenPos(G);
    splash(G, pos.x, fish.zone.y, 20);
    sfx.splash(fish.kg > 4);
  }
  f.jumpT = Math.max(0, f.jumpT - dt);

  const sweet = sweetZone(G);
  const inSweet = f.tension >= sweet.lo && f.tension <= sweet.hi;
  const leanInput = (input.left ? -1 : 0) + (input.right ? 1 : 0);
  const leanHelp = f.lean !== 0 && leanInput === f.lean;
  const leanFight = f.lean !== 0 && leanInput === -f.lean;

  if (input.hold) {
    // Reeling: tension climbs with the fish's pull, distance falls.
    const climb = (13 + f.pull * 11) * (1 - G.gear.line * 0.13);
    f.tension += climb * dt;
    const reelRate = (8.6 + G.gear.rod * 1.1) * (inSweet ? 1.3 : 0.82) * (tired ? 1.45 : 1)
      / (1 + fish.kg * 0.055);
    f.dist -= reelRate * dt;
    f.stamina -= (inSweet ? 15 : 6.5) * dt;
    f.clickT -= dt;
    if (f.clickT <= 0) {
      f.clickT = clamp(0.16 - f.tension * 0.0009, 0.05, 0.16);
      sfx.reelClick(f.tension);
    }
    if (f.tension > 82) {
      f.creakT -= dt;
      if (f.creakT <= 0) { f.creakT = 0.4; sfx.creak(); }
    }
  } else {
    // Giving line: tension bleeds, the fish drags distance back out.
    f.tension -= 30 * dt;
    f.dist += f.pull * 3.4 * dt * (tired ? 0.4 : 1);
    f.stamina -= 1.6 * dt;
  }
  if (leanHelp) f.tension -= 9 * dt;
  if (leanFight) f.tension += 12 * dt;
  f.tension = clamp(f.tension, 0, 104);
  f.stamina = Math.max(0, f.stamina);
  G.rodBend = clamp(f.tension / 100, 0, 1);
  G.shake = f.tension > 88 ? (f.tension - 88) / 12 : 0;

  if (f.tension >= 100) {
    G.stats.snapped++;
    G.shake = 1;
    say(G, 'The line snapped! Ease off before the meter fills.', 'bad', 3.2);
    splash(G, G.bobber.x, G.bobber.y, 24);
    sfx.snap();
    endCast(G);
  } else if (f.dist >= 112) {
    G.stats.escaped++;
    say(G, 'It dragged the line out and slipped the hook…', 'bad', 3.2);
    sfx.escape();
    endCast(G);
  } else if (f.dist <= 0) {
    landFish(G);
  }
}

// Screen position of the hooked fish: distance maps bobber → pier, and a
// surge jump arcs it out of the water where the judge can see it.
export function fishScreenPos(G) {
  const f = G.fight;
  const fish = G.hooked;
  const t = clamp(1 - f.dist / 112, 0, 1);
  const x = G.bobber.x + (VIEW.fisherX + 150 - G.bobber.x) * t;
  const depth = 64 + fish.species.rarity * 7;
  let y = fish.zone.y + depth * (1 - t * 0.55);
  if (f.jumpT > 0) {
    const arc = Math.sin((1 - f.jumpT / 0.62) * Math.PI);
    y = fish.zone.y - 58 * arc;
  }
  return { x, y, jumping: f.jumpT > 0 };
}

function landFish(G) {
  const fish = G.hooked;
  const perfectBonus = G.bobber.perfect ? 1.1 : 1;
  const value = Math.max(3, Math.round(
    fish.kg * fish.species.price * (1 + G.gear.cooler * 0.12) * perfectBonus,
  ));
  const record = { species: fish.species, kg: fish.kg, value, zone: fish.zone, perfect: G.bobber.perfect };
  G.catchesToday.push(record);
  G.worthToday += value;
  G.coins += value;
  const entry = G.journal[fish.species.id] || { count: 0, bestKg: 0 };
  entry.count++;
  entry.bestKg = Math.max(entry.bestKg, fish.kg);
  G.journal[fish.species.id] = entry;
  G.lastCatch = { ...record, number: G.catchesToday.length, newSpecies: entry.count === 1 };
  errandProgress(G, 'catches', 1);
  errandProgress(G, 'worth', value);
  if (fish.species.rarity >= 3) errandProgress(G, 'rare', 1);
  if (fish.zone.id === 'deep') errandProgress(G, 'deep', 1);
  errandProgress(G, 'heavy', fish.kg);
  splash(G, VIEW.fisherX + 150, VIEW.deckY + 40, 30, '#ffe9a8');
  sfx.caught(fish.species.rarity);
  G.phase = 'card';
  G.fight = null;
  G.rodBend = 0;
  G.shake = 0;
}

export function dismissCard(G) {
  if (G.phase !== 'card') return;
  endCast(G);
  checkDayEnd(G);
}

// --- shop --------------------------------------------------------------------

export function shopRows(G) {
  const rows = [];
  for (const b of BAITS.slice(1)) {
    rows.push({
      kind: 'bait', id: b.id, name: `${b.name} ×${b.pack}`, price: b.price,
      detail: `Stock ${G.baitStock[b.id]} · rarer fish, quicker bites`,
      owned: null,
    });
  }
  for (const g of GEAR) {
    const tier = G.gear[g.id];
    rows.push({
      kind: 'gear', id: g.id,
      name: tier >= 3 ? g.tiers[3] : `${g.tiers[tier]} → ${g.tiers[tier + 1]}`,
      price: tier >= 3 ? null : g.prices[tier],
      detail: { rod: 'Wider bite window, faster reel', line: 'Tension climbs slower',
        cooler: 'Catches sell for +12% a tier', lantern: 'Dusk draws rarer fish' }[g.id],
      owned: tier,
    });
  }
  return rows;
}

export function buyRow(G, index) {
  const row = shopRows(G)[index];
  if (!row || row.price === null) { sfx.denied(); return false; }
  if (G.coins < row.price) {
    say(G, `Not enough coins for ${row.name} (${row.price}c).`, 'bad');
    sfx.denied();
    return false;
  }
  G.coins -= row.price;
  if (row.kind === 'bait') {
    const b = BAITS.find((x) => x.id === row.id);
    G.baitStock[row.id] += b.pack;
    floater(G, 640, 190, `+${b.pack} ${b.name}`, '#9fe8c0');
  } else {
    G.gear[row.id]++;
    const g = GEAR.find((x) => x.id === row.id);
    floater(G, 640, 190, g.tiers[G.gear[row.id]], '#ffd94d');
  }
  sfx.coin();
  return true;
}

export function cycleBait(G, dir) {
  for (let step = 0; step < BAITS.length; step++) {
    G.baitIndex = (G.baitIndex + dir + BAITS.length) % BAITS.length;
    if (G.baitStock[bait(G).id] > 0) break;
  }
  say(G, `Bait: ${bait(G).name}${bait(G).id === 'worm' ? ' (endless)' : ` ×${G.baitStock[bait(G).id]}`}`, 'info', 1.6);
  sfx.ui();
}

// --- the day -----------------------------------------------------------------

function checkDayEnd(G) {
  if (G.clockMin >= DAY.endMin && G.phase === 'aim') {
    const score = G.worthToday + G.catchesToday.length * 25;
    G.grade = score >= 1500 ? 'S' : score >= 1000 ? 'A' : score >= 650 ? 'B' : score >= 350 ? 'C' : 'D';
    G.phase = 'dayEnd';
    sfx.dayEnd(G.grade);
  }
}

export function nextDay(G) {
  G.day++;
  G.clockMin = DAY.startMin;
  G.catchesToday = [];
  G.worthToday = 0;
  G.weather = pick(WEATHERS.slice(0, 3));
  G.weatherTimer = range(120, 200);
  G.stats = { perfect: 0, casts: 0, snapped: 0, escaped: 0, missed: 0 };
  rollErrands(G);
  G.phase = 'aim';
  say(G, `Day ${G.day} on Lantern Pier. The noticeboard has fresh errands.`, 'good', 3.4);
}

// --- main update ---------------------------------------------------------------

export function update(G, input, dt) {
  G.time += dt;
  // Ambient life always ticks, even under overlays.
  for (const p of G.particles) {
    p.age += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += p.grav * dt;
  }
  G.particles = G.particles.filter((p) => p.age < p.life);
  for (const r of G.ripples) r.age += dt;
  G.ripples = G.ripples.filter((r) => r.age < 1.6);
  for (const f of G.floaters) f.age += dt;
  G.floaters = G.floaters.filter((f) => f.age < 2.4);
  if (G.frozen || G.overlay || G.phase === 'title' || G.phase === 'dayEnd') return;

  // Clock and weather.
  G.clockMin += (dt * 60) / DAY.secPerHour;
  G.weatherTimer -= dt;
  if (G.weatherTimer <= 0) {
    G.weatherTimer = range(130, 220);
    const next = pick(WEATHERS);
    if (next.id !== G.weather.id) {
      G.weather = next;
      say(G, `The weather turns: ${next.name}.`, 'info', 2.6);
    }
  }
  if (G.phase === 'aim') checkDayEnd(G);
  if (G.phase === 'dayEnd') return;

  const aimSpeed = 340;
  if (G.phase === 'aim' || G.phase === 'charge') {
    if (input.left) G.aimX -= aimSpeed * dt;
    if (input.right) G.aimX += aimSpeed * dt;
    if (input.mouseX !== null && input.mouseMoved) G.aimX = input.mouseX;
    G.aimX = clamp(G.aimX, 500, 1246);
  }

  switch (G.phase) {
    case 'charge': {
      G.power += G.powerDir * 118 * dt;
      if (G.power >= 100) { G.power = 100; G.powerDir = -1; }
      if (G.power <= 0) { G.power = 0; G.powerDir = 1; }
      G.rodBend = G.power / 160;
      break;
    }
    case 'flight': {
      const b = G.bobber;
      b.vy += 900 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.y >= b.zone.y && b.vy > 0) startWaiting(G);
      break;
    }
    case 'wait': {
      const b = G.bobber;
      b.dip = Math.max(0, b.dip - dt * 2.2);
      G.waitTimer -= dt;
      if (G.nibblesLeft > 0) {
        G.nibbleTimer -= dt;
        if (G.nibbleTimer <= 0) {
          G.nibblesLeft--;
          G.nibbleTimer = Math.max(0.4, G.waitTimer * range(0.35, 0.7));
          b.dip = 0.55;
          G.ripples.push({ x: b.x, y: b.y + 4, age: 0, size: 5 });
          sfx.nibble();
        }
      }
      if (G.waitTimer <= 0) startBite(G);
      break;
    }
    case 'bite': {
      G.biteTimer -= dt;
      G.bobber.dip = 1;
      if (G.biteTimer <= 0) {
        G.stats.missed++;
        say(G, 'It felt the hook and let go. Strike on the golden !', 'bad', 3);
        sfx.escape();
        endCast(G);
      }
      break;
    }
    case 'fight':
      updateFight(G, input, dt);
      break;
    default:
      G.rodBend = Math.max(0, G.rodBend - dt * 2);
  }
  if (G.phase !== 'fight') G.shake = Math.max(0, G.shake - dt * 2.4);
}

export { ZONES, zoneAt };
