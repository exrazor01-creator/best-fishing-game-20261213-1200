// Staged screenshot scenes (?shot=start|reel|log|catch).
//
// Each scene freezes a real game state — same update/paint path a player
// sees, no compositing — arranged so the four frames together show the
// whole loop: the pier at dawn, a golden-hour fight with the fish jumping
// on the line, the journal with the day's ledger, and a counted catch
// card. window.__shotReady tells the capture script the frame is staged.

import { SPECIES, ZONES, speciesById } from './tables.js';

function ledger(G, rows) {
  G.catchesToday = rows.map(([id, kg, value, zone]) => ({
    species: speciesById(id), kg, value, zone: ZONES[zone], perfect: false,
  }));
  G.worthToday = rows.reduce((sum, r) => sum + r[2], 0);
  for (const c of G.catchesToday) {
    const entry = G.journal[c.species.id] || { count: 0, bestKg: 0 };
    entry.count++;
    entry.bestKg = Math.max(entry.bestKg, c.kg);
    G.journal[c.species.id] = entry;
  }
}

const SIX_FISH = [
  ['sprat', 0.42, 9, 0],
  ['perch', 1.35, 49, 1],
  ['darter', 1.05, 51, 1],
  ['bream', 2.7, 162, 1],
  ['eel', 2.1, 147, 2],
  ['tuna', 2.46, 207, 2],
]; // worth 625c

export function stageScene(G, name) {
  G.frozen = true;
  G.message = null;
  if (name === 'start') {
    G.phase = 'title';
    G.clockMin = 395; // just after dawn
    G.coins = 120;
  } else if (name === 'reel') {
    G.phase = 'fight';
    G.clockMin = 1064; // golden hour
    G.weather = { id: 'breeze', name: 'Sea Breeze', bite: 0.9, rare: 0.15, pull: 1, rain: 0, fog: 0 };
    G.coins = 745;
    G.baitIndex = 2;
    G.baitStock.glow = 4;
    G.gear = { rod: 1, line: 1, cooler: 1, lantern: 1 };
    ledger(G, SIX_FISH);
    const species = speciesById('tuna');
    G.hooked = { species, kg: 5.9, zone: ZONES[2] };
    G.bobber = { x: 1105, y: ZONES[2].y, landX: 1105, zone: ZONES[2], perfect: true, dip: 0, settled: true };
    G.fight = {
      dist: 38, startDist: 108, tension: 58, stamina: 46, maxStamina: 122,
      phaseT: 3.1, lean: 1, pull: 1.9, surge: true, jumpT: 0.34, clickT: 0, creakT: 0,
    };
    G.rodBend = 0.58;
    G.time = 42;
  } else if (name === 'log') {
    G.phase = 'aim';
    G.overlay = 'log';
    G.clockMin = 1064;
    G.coins = 745;
    G.baitIndex = 2;
    G.baitStock.glow = 4;
    ledger(G, SIX_FISH);
    // Two more species met on earlier days, so the journal shows progress.
    G.journal.minnow = { count: 4, bestKg: 0.61 };
    G.journal.koi = { count: 1, bestKg: 2.9 };
    G.time = 42;
  } else if (name === 'catch') {
    G.phase = 'card';
    G.clockMin = 1096; // dusk, lanterns lit
    G.coins = 1157;
    G.baitIndex = 2;
    G.baitStock.glow = 3;
    G.gear = { rod: 1, line: 1, cooler: 1, lantern: 2 };
    ledger(G, SIX_FISH);
    const koi = speciesById('koi');
    const record = { species: koi, kg: 3.86, value: 412, zone: ZONES[1], perfect: true };
    G.catchesToday.push(record);
    G.worthToday += record.value;
    G.journal.koi = { count: 1, bestKg: 3.86 };
    G.lastCatch = { ...record, number: 7, newSpecies: true };
    G.time = 42;
  } else {
    G.frozen = false;
    return false;
  }
  window.__shotReady = true;
  return true;
}

export { SPECIES };
