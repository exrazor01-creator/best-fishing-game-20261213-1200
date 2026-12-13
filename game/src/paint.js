// Procedural canvas painting for Ember Tide — Lantern Pier.
//
// No images: sky, sea, pier, fisher, fish and every panel are drawn from
// shapes each frame. The palette is keyed to the game clock, so dawn,
// noon, golden hour and lantern-lit dusk are the same pier in four moods.
// Decorative randomness (clouds, kelp, the ambient school) comes from a
// fixed local stream, never the game RNG, so painting cannot change luck.

import { BAITS, RARITY_NAME, RARITY_STARS, SPECIES, VIEW, ZONES } from './tables.js';
import { bait, fishScreenPos, isDusk, predictedLanding, rodTip, shopRows, sweetZone } from './state.js';
import { clamp, lerp } from './rng.js';

const W = VIEW.w;
const H = VIEW.h;

// --- small helpers -----------------------------------------------------------

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function hexRgb(hex) {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}
function mix(a, b, t) {
  const A = hexRgb(a);
  const B = hexRgb(b);
  return `rgb(${A.map((v, i) => Math.round(lerp(v, B[i], t))).join(',')})`;
}
function alpha(hex, a) {
  const [r, g, b] = hexRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}

// Clock-keyed palettes: [minute, skyTop, skyLow, seaTop, seaDeep, sunGlow]
const PALETTES = [
  [360, '#3d4a7a', '#f2a65a', '#2e6f7e', '#173f52', '#ffb36b'],
  [540, '#5f9fd6', '#cfe8f2', '#3d93a8', '#1d5a70', '#fff3c4'],
  [780, '#4a90d9', '#d8f0f7', '#35a3b5', '#1a637c', '#fffbe8'],
  [1020, '#5d84c4', '#f7d9a0', '#35879b', '#1c5468', '#ffe3a3'],
  [1080, '#4a4478', '#f28c54', '#2e6f7e', '#173f52', '#ff9e57'],
  [1170, '#232347', '#8a4a63', '#1e4a5e', '#0f2c3d', '#f28c54'],
];

function paletteAt(min) {
  let i = 0;
  while (i < PALETTES.length - 2 && min > PALETTES[i + 1][0]) i++;
  const a = PALETTES[i];
  const b = PALETTES[i + 1];
  const t = clamp((min - a[0]) / (b[0] - a[0]), 0, 1);
  return {
    skyTop: mix(a[1], b[1], t), skyLow: mix(a[2], b[2], t),
    seaTop: mix(a[3], b[3], t), seaDeep: mix(a[4], b[4], t), glow: mix(a[5], b[5], t),
  };
}

// Fixed decorative scatter (clouds, kelp, coral, stars) from a tiny LCG.
function scatter(seed, n) {
  let s = seed >>> 0;
  const out = [];
  for (let i = 0; i < n; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    out.push(s / 4294967296);
  }
  return out;
}
const CLOUDS = scatter(41, 40);
const KELP = scatter(97, 60);
const STARS = scatter(7, 90);

export function clockLabel(min) {
  const h = Math.floor(min / 60);
  const m = Math.floor(min % 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

// --- fish portrait -------------------------------------------------------------
// One painter for the fish on the line, the catch card and the journal, so
// a species always looks like itself. `size` is body length in px, `dir`
// faces left (-1, toward the pier) or right (1); `flop` bends the tail.

export function drawFish(ctx, species, x, y, size, dir = -1, flop = 0, silhouette = false) {
  const body = silhouette ? '#22303c' : species.body;
  const belly = silhouette ? '#22303c' : species.belly;
  const fin = silhouette ? '#1a2733' : species.fin;
  const L = size;
  const depth = species.shape === 'flat' ? L * 0.16 : species.shape === 'long' ? L * 0.22 : L * 0.33;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(dir, 1);
  ctx.rotate(Math.sin(flop * Math.PI * 2) * 0.14);

  // Tail fin, wagging with the flop phase.
  const wag = Math.sin(flop * Math.PI * 2) * L * 0.08;
  ctx.fillStyle = fin;
  ctx.beginPath();
  ctx.moveTo(-L * 0.42, 0);
  ctx.quadraticCurveTo(-L * 0.62, -depth * 0.9 + wag, -L * 0.66, -depth * 1.05 + wag);
  ctx.quadraticCurveTo(-L * 0.56, wag * 0.4, -L * 0.66, depth * 1.05 + wag);
  ctx.quadraticCurveTo(-L * 0.62, depth * 0.9 + wag, -L * 0.42, 0);
  ctx.fill();

  // Body: a teardrop, blunt at the head (right, before the dir flip).
  const grad = ctx.createLinearGradient(0, -depth, 0, depth);
  grad.addColorStop(0, body);
  grad.addColorStop(0.72, body);
  grad.addColorStop(1, belly);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(L * 0.5, 0);
  ctx.bezierCurveTo(L * 0.34, -depth, -L * 0.1, -depth * 1.02, -L * 0.46, -depth * 0.28);
  ctx.bezierCurveTo(-L * 0.52, 0, -L * 0.52, 0, -L * 0.46, depth * 0.28);
  ctx.bezierCurveTo(-L * 0.1, depth * 1.02, L * 0.34, depth, L * 0.5, 0);
  ctx.fill();

  if (!silhouette) {
    // Markings clipped to the body.
    ctx.save();
    ctx.clip();
    if (species.marks === 'stripes') {
      ctx.fillStyle = alpha(species.fin, 0.55);
      for (let i = 0; i < 4; i++) {
        const sx = L * (0.22 - i * 0.17);
        ctx.beginPath();
        ctx.ellipse(sx, 0, L * 0.045, depth * 1.05, 0.25, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (species.marks === 'spots') {
      ctx.fillStyle = alpha(species.fin, 0.6);
      const spots = scatter(species.id.length * 31 + 5, 14);
      for (let i = 0; i < 7; i++) {
        ctx.beginPath();
        ctx.arc(L * (0.3 - spots[i * 2] * 0.65), (spots[i * 2 + 1] - 0.5) * depth * 1.3,
          L * 0.035 + spots[i] * L * 0.02, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (species.marks === 'glow') {
      ctx.fillStyle = 'rgba(255,233,168,0.85)';
      for (let i = 0; i < 5; i++) {
        ctx.beginPath();
        ctx.arc(L * (0.28 - i * 0.15), depth * 0.42, L * 0.028, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // Dorsal + pectoral fins.
  ctx.fillStyle = fin;
  ctx.beginPath();
  ctx.moveTo(L * 0.12, -depth * 0.82);
  ctx.quadraticCurveTo(-L * 0.05, -depth * 1.32, -L * 0.28, -depth * 0.78);
  ctx.quadraticCurveTo(-L * 0.05, -depth * 0.62, L * 0.12, -depth * 0.82);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(L * 0.16, depth * 0.3);
  ctx.quadraticCurveTo(L * 0.02, depth * 0.95, -L * 0.1, depth * 0.9);
  ctx.quadraticCurveTo(L * 0.02, depth * 0.45, L * 0.16, depth * 0.3);
  ctx.fill();

  // Gill curve and eye.
  ctx.strokeStyle = alpha(silhouette ? '#10181f' : species.fin, 0.7);
  ctx.lineWidth = Math.max(1.4, L * 0.018);
  ctx.beginPath();
  ctx.arc(L * 0.3, 0, depth * 0.72, -1.1, 1.1);
  ctx.stroke();
  if (!silhouette) {
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(L * 0.36, -depth * 0.22, L * 0.045, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#14202a';
    ctx.beginPath(); ctx.arc(L * 0.375, -depth * 0.22, L * 0.024, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

// --- scenery -------------------------------------------------------------------

function paintSky(ctx, G, pal) {
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW.horizon + 30);
  grad.addColorStop(0, pal.skyTop);
  grad.addColorStop(1, pal.skyLow);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, VIEW.horizon + 30);

  const dayT = clamp((G.clockMin - 360) / 810, 0, 1);
  const sunX = 170 + dayT * 930;
  const sunY = 318 - Math.sin(dayT * Math.PI) * 225;
  const glow = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 190);
  glow.addColorStop(0, 'rgba(255,214,140,0.75)');
  glow.addColorStop(1, 'rgba(255,214,140,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(sunX - 200, sunY - 200, 400, 400);
  ctx.fillStyle = pal.glow;
  ctx.beginPath(); ctx.arc(sunX, sunY, 29, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff6da';
  ctx.beginPath(); ctx.arc(sunX, sunY, 21, 0, Math.PI * 2); ctx.fill();

  if (isDusk(G)) {
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    for (let i = 0; i < 45; i++) {
      const sx = STARS[i * 2] * W;
      const sy = STARS[i * 2 + 1] * 210;
      ctx.globalAlpha = 0.25 + 0.55 * Math.abs(Math.sin(G.time * 1.3 + i));
      ctx.fillRect(sx, sy, 2, 2);
    }
    ctx.globalAlpha = 1;
  }

  // Clouds drift slowly; dawn and dusk tint them ember underneath.
  for (let i = 0; i < 9; i++) {
    const cx = ((CLOUDS[i * 4] * 1500 + G.time * (4 + CLOUDS[i * 4 + 1] * 6)) % 1500) - 110;
    const cy = 42 + CLOUDS[i * 4 + 2] * 170;
    const s = 0.6 + CLOUDS[i * 4 + 3] * 0.9;
    ctx.fillStyle = 'rgba(255,252,248,0.82)';
    for (const [ox, oy, r] of [[0, 0, 34], [36, 6, 26], [-38, 8, 24], [12, -14, 24]]) {
      ctx.beginPath();
      ctx.ellipse(cx + ox * s, cy + oy * s, r * s * 1.5, r * s * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = isDusk(G) || G.clockMin < 500 ? 'rgba(242,140,84,0.35)' : 'rgba(160,190,220,0.25)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 16 * s, 58 * s, 12 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Distant islands and the lighthouse rock on the right.
  ctx.fillStyle = 'rgba(43,74,96,0.55)';
  ctx.beginPath();
  ctx.moveTo(560, VIEW.horizon);
  ctx.quadraticCurveTo(640, 282, 730, VIEW.horizon);
  ctx.quadraticCurveTo(800, 296, 880, VIEW.horizon);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(35,62,82,0.8)';
  ctx.beginPath();
  ctx.moveTo(1120, VIEW.horizon + 6);
  ctx.quadraticCurveTo(1180, 296, 1240, VIEW.horizon + 6);
  ctx.lineTo(1280, VIEW.horizon + 6);
  ctx.lineTo(1280, VIEW.horizon + 26);
  ctx.lineTo(1120, VIEW.horizon + 26);
  ctx.closePath(); ctx.fill();
  paintLighthouse(ctx, G);
}

function paintLighthouse(ctx, G) {
  const x = 1196;
  const base = 300;
  ctx.fillStyle = '#e8e2d4';
  ctx.beginPath();
  ctx.moveTo(x - 13, base); ctx.lineTo(x - 9, base - 74); ctx.lineTo(x + 9, base - 74); ctx.lineTo(x + 13, base);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#c14b3a';
  ctx.fillRect(x - 11.5, base - 56, 23, 13);
  ctx.fillRect(x - 10.5, base - 30, 21, 13);
  ctx.fillStyle = '#2c3e50';
  ctx.fillRect(x - 8, base - 88, 16, 14);
  ctx.beginPath();
  ctx.moveTo(x - 12, base - 88); ctx.lineTo(x, base - 102); ctx.lineTo(x + 12, base - 88);
  ctx.closePath(); ctx.fill();
  const lit = isDusk(G) || G.clockMin < 470;
  ctx.fillStyle = lit ? '#ffe9a8' : '#9fb6c4';
  ctx.fillRect(x - 5, base - 85, 10, 9);
  if (lit) {
    const ang = Math.sin(G.time * 0.45) * 0.5 + 2.65;
    const grad = ctx.createLinearGradient(x, base - 80, x + Math.cos(ang) * 420, base - 80 + Math.sin(ang) * 420);
    grad.addColorStop(0, 'rgba(255,233,168,0.4)');
    grad.addColorStop(1, 'rgba(255,233,168,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(x, base - 80);
    ctx.lineTo(x + Math.cos(ang - 0.07) * 430, base - 80 + Math.sin(ang - 0.07) * 430);
    ctx.lineTo(x + Math.cos(ang + 0.07) * 430, base - 80 + Math.sin(ang + 0.07) * 430);
    ctx.closePath(); ctx.fill();
  }
}

function paintSea(ctx, G, pal) {
  const grad = ctx.createLinearGradient(0, VIEW.horizon, 0, H);
  grad.addColorStop(0, pal.seaTop);
  grad.addColorStop(0.45, pal.seaDeep);
  grad.addColorStop(1, '#0d2c3d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, VIEW.horizon, W, H - VIEW.horizon);

  // Sun glitter column.
  const dayT = clamp((G.clockMin - 360) / 810, 0, 1);
  const sunX = 170 + dayT * 930;
  ctx.fillStyle = 'rgba(255,226,160,0.5)';
  for (let i = 0; i < 46; i++) {
    const yy = VIEW.horizon + 8 + i * 7.5;
    const spread = 14 + i * 2.6;
    const xx = sunX + Math.sin(G.time * 2.2 + i * 1.7) * spread * 0.55 + (CLOUDS[i % 40] - 0.5) * spread;
    ctx.globalAlpha = 0.1 + 0.3 * Math.abs(Math.sin(G.time * 3 + i * 2.3));
    ctx.fillRect(xx, yy, 12 + i * 0.7, 2.2);
  }
  ctx.globalAlpha = 1;

  // Wave strokes, denser and longer toward the viewer.
  ctx.strokeStyle = 'rgba(230,248,250,0.35)';
  ctx.lineWidth = 2;
  for (let row = 0; row < 9; row++) {
    const yy = 356 + row * 40;
    for (let i = 0; i < 7; i++) {
      const xx = ((i * 197 + row * 89 + G.time * (10 + row * 3)) % 1400) - 60;
      ctx.globalAlpha = 0.12 + row * 0.035;
      ctx.beginPath();
      ctx.moveTo(xx, yy + Math.sin(G.time * 1.6 + i + row) * 2.5);
      ctx.quadraticCurveTo(xx + 26, yy - 4, xx + 52 + row * 5, yy);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;

  // Underwater cutaway: god rays, kelp, coral, sand, ambient school.
  ctx.save();
  ctx.beginPath();
  ctx.rect(430, 512, W - 430, H - 512);
  ctx.clip();
  ctx.fillStyle = 'rgba(10,44,62,0.42)';
  ctx.fillRect(430, 512, W - 430, H - 512);
  ctx.fillStyle = 'rgba(190,235,240,0.07)';
  for (let i = 0; i < 5; i++) {
    const rx = 560 + i * 150 + Math.sin(G.time * 0.3 + i) * 18;
    ctx.beginPath();
    ctx.moveTo(rx, 512); ctx.lineTo(rx + 44, 512); ctx.lineTo(rx + 110, H); ctx.lineTo(rx + 30, H);
    ctx.closePath(); ctx.fill();
  }
  // Ambient school silhouettes.
  ctx.fillStyle = 'rgba(16,52,72,0.75)';
  for (let i = 0; i < 11; i++) {
    const sx = 520 + ((i * 83 + G.time * 26) % 720);
    const sy = 596 + Math.sin(G.time * 1.4 + i * 1.3) * 16 + (i % 3) * 22;
    ctx.beginPath();
    ctx.ellipse(sx, sy, 13, 4.6, 0, 0, Math.PI * 2);
    ctx.moveTo(sx - 12, sy);
    ctx.lineTo(sx - 20, sy - 5);
    ctx.lineTo(sx - 20, sy + 5);
    ctx.closePath(); ctx.fill();
  }
  // Kelp strands swaying from the sand.
  for (let i = 0; i < 16; i++) {
    const kx = 470 + KELP[i * 3] * 790;
    const kh = 52 + KELP[i * 3 + 1] * 84;
    const sway = Math.sin(G.time * 0.9 + i * 1.7) * 13;
    ctx.strokeStyle = i % 3 ? 'rgba(46,125,94,0.8)' : 'rgba(84,160,110,0.8)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(kx, H - 16);
    ctx.quadraticCurveTo(kx + sway * 0.4, H - 16 - kh * 0.55, kx + sway, H - 16 - kh);
    ctx.stroke();
    ctx.fillStyle = 'rgba(84,160,110,0.75)';
    ctx.beginPath();
    ctx.ellipse(kx + sway, H - 16 - kh, 6, 11, sway * 0.02, 0, Math.PI * 2);
    ctx.fill();
  }
  // Coral fans and rocks on the sand bed.
  ctx.fillStyle = '#c9b18a';
  ctx.beginPath();
  ctx.moveTo(430, H);
  for (let x = 430; x <= W; x += 60) ctx.lineTo(x, H - 18 - Math.sin(x * 0.02) * 7);
  ctx.lineTo(W, H);
  ctx.closePath(); ctx.fill();
  for (let i = 0; i < 8; i++) {
    const cx = 520 + KELP[i * 5 + 2] * 720;
    ctx.fillStyle = i % 2 ? '#e2703a' : '#c95d7b';
    for (let b = -2; b <= 2; b++) {
      ctx.beginPath();
      ctx.ellipse(cx + b * 9, H - 30 - Math.abs(2 - Math.abs(b)) * 7, 5, 15 - Math.abs(b) * 2.4, b * 0.32, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();

  // Zone buoys with name plates — the spots matter, so label them.
  for (const z of ZONES) {
    const bx = (z.x0 + z.x1) / 2;
    const bob = Math.sin(G.time * 1.8 + bx * 0.01) * 3;
    ctx.fillStyle = '#8a4f2a';
    ctx.fillRect(bx - 3, z.y - 26 + bob, 6, 26);
    ctx.fillStyle = z.tint;
    ctx.beginPath(); ctx.arc(bx, z.y - 30 + bob, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(13,38,52,0.72)';
    const label = z.name.toUpperCase();
    ctx.font = '700 13px system-ui, sans-serif';
    const tw = ctx.measureText(label).width;
    rr(ctx, bx - tw / 2 - 9, z.y + 14, tw + 18, 22, 11);
    ctx.fill();
    ctx.fillStyle = '#eaf6f8';
    ctx.textAlign = 'center';
    ctx.fillText(label, bx, z.y + 29);
  }
}

function paintPier(ctx, G) {
  const deckY = VIEW.deckY;
  // Posts into the water.
  ctx.fillStyle = '#5d4030';
  for (const px of [36, 150, 264, 378, 452]) {
    ctx.fillRect(px, deckY + 8, 15, 190);
    ctx.fillStyle = 'rgba(230,248,250,0.3)';
    ctx.fillRect(px - 6, deckY + 96 + Math.sin(G.time * 2 + px) * 2, 27, 3);
    ctx.fillStyle = '#5d4030';
  }
  // Deck planks with gaps and grain.
  for (let x = 0; x < 478; x += 34) {
    ctx.fillStyle = (x / 34) % 2 ? '#8a6242' : '#7d583a';
    ctx.fillRect(x, deckY, 31, 15);
    ctx.fillStyle = 'rgba(60,38,22,0.5)';
    ctx.fillRect(x + 4, deckY + 4, 22, 2);
    ctx.fillRect(x + 7, deckY + 10, 16, 2);
  }
  ctx.fillStyle = '#6b4a30';
  ctx.fillRect(0, deckY + 15, 478, 9);

  // Signpost.
  ctx.fillStyle = '#5d4030';
  ctx.fillRect(56, deckY - 118, 9, 118);
  ctx.fillStyle = '#f3e5c8';
  rr(ctx, 18, deckY - 150, 150, 38, 6); ctx.fill();
  ctx.strokeStyle = '#8a6242'; ctx.lineWidth = 3;
  rr(ctx, 18, deckY - 150, 150, 38, 6); ctx.stroke();
  ctx.fillStyle = '#4a3220';
  ctx.font = '800 17px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('LANTERN PIER', 93, deckY - 125);

  // Crates, rope coil, bucket of today's catch (tails = counted catches).
  ctx.fillStyle = '#a67c52';
  ctx.fillRect(96, deckY - 44, 46, 44);
  ctx.fillRect(112, deckY - 82, 40, 38);
  ctx.strokeStyle = '#6b4a30'; ctx.lineWidth = 3;
  ctx.strokeRect(96, deckY - 44, 46, 44);
  ctx.strokeRect(112, deckY - 82, 40, 38);
  ctx.beginPath(); ctx.moveTo(96, deckY - 44); ctx.lineTo(142, deckY); ctx.stroke();
  ctx.strokeStyle = '#c9b18a'; ctx.lineWidth = 5;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.ellipse(196, deckY - 5 - i * 5, 24 - i * 5, 7 - i, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  const bucketX = 248;
  ctx.fillStyle = '#7d8a94';
  ctx.beginPath();
  ctx.moveTo(bucketX - 24, deckY - 42); ctx.lineTo(bucketX + 24, deckY - 42);
  ctx.lineTo(bucketX + 18, deckY); ctx.lineTo(bucketX - 18, deckY);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#5d6a72';
  ctx.fillRect(bucketX - 24, deckY - 42, 48, 7);
  const tails = Math.min(G.catchesToday.length, 6);
  for (let i = 0; i < tails; i++) {
    const tx = bucketX - 15 + i * 6;
    ctx.fillStyle = G.catchesToday[i].species.fin;
    ctx.beginPath();
    ctx.moveTo(tx, deckY - 40);
    ctx.lineTo(tx - 5, deckY - 58 - (i % 3) * 4);
    ctx.lineTo(tx + 6, deckY - 56 - (i % 2) * 5);
    ctx.closePath(); ctx.fill();
  }
  if (G.catchesToday.length > 0) {
    ctx.fillStyle = 'rgba(13,38,52,0.78)';
    rr(ctx, bucketX - 34, deckY + 28, 68, 24, 12); ctx.fill();
    ctx.fillStyle = '#ffe9a8';
    ctx.font = '800 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`× ${G.catchesToday.length}`, bucketX, deckY + 45);
  }

  // Lantern posts; the glow pool grows with lantern tier and dusk.
  for (const lx of [452, 24]) {
    ctx.fillStyle = '#4a3626';
    ctx.fillRect(lx - 4, deckY - 132, 8, 132);
    ctx.fillRect(lx - 4, deckY - 132, lx === 452 ? -26 : 26, 7);
    const hx = lx === 452 ? lx - 26 : lx + 26;
    const lit = isDusk(G) || G.clockMin < 500 || G.gear.lantern >= 2;
    if (lit) {
      const radius = 66 + G.gear.lantern * 26;
      const glow = ctx.createRadialGradient(hx, deckY - 108, 4, hx, deckY - 108, radius);
      glow.addColorStop(0, 'rgba(255,214,140,0.55)');
      glow.addColorStop(1, 'rgba(255,214,140,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(hx - radius, deckY - 108 - radius, radius * 2, radius * 2);
    }
    ctx.fillStyle = '#2c3e50';
    rr(ctx, hx - 11, deckY - 126, 22, 30, 4); ctx.fill();
    ctx.fillStyle = lit ? '#ffd94d' : '#b8ccd4';
    rr(ctx, hx - 7, deckY - 121, 14, 20, 3); ctx.fill();
  }
}

function paintFisher(ctx, G) {
  const x = VIEW.fisherX;
  const deckY = VIEW.deckY;
  const breathe = Math.sin(G.time * 1.7) * 1.6;
  const lean = G.phase === 'fight' ? G.rodBend * 7 : G.phase === 'charge' ? -G.power * 0.05 : 0;

  // Boots and legs.
  ctx.fillStyle = '#33424f';
  ctx.fillRect(x - 17, deckY - 52, 13, 46);
  ctx.fillRect(x + 6, deckY - 52, 13, 46);
  ctx.fillStyle = '#22303c';
  ctx.fillRect(x - 20, deckY - 9, 20, 9);
  ctx.fillRect(x + 4, deckY - 9, 21, 9);

  // Coat with a belt and a pocket of bait.
  const coatGrad = ctx.createLinearGradient(x, deckY - 140, x, deckY - 40);
  coatGrad.addColorStop(0, '#2e7d74');
  coatGrad.addColorStop(1, '#1f5a54');
  ctx.fillStyle = coatGrad;
  ctx.beginPath();
  ctx.moveTo(x - 24 + lean, deckY - 138 + breathe);
  ctx.quadraticCurveTo(x + 26 + lean, deckY - 140 + breathe, x + 23, deckY - 44);
  ctx.lineTo(x - 22, deckY - 44);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#8a5a34';
  ctx.fillRect(x - 22, deckY - 76, 45, 8);
  ctx.fillStyle = '#ffd94d';
  ctx.fillRect(x - 3, deckY - 75, 9, 6);
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  rr(ctx, x - 18, deckY - 64, 15, 13, 3); ctx.fill();

  // Head, beard, sou'wester hat, fluttering scarf.
  const headY = deckY - 156 + breathe;
  ctx.fillStyle = '#e8b48c';
  ctx.beginPath(); ctx.arc(x + 4 + lean, headY, 17, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#6b4a30';
  ctx.beginPath();
  ctx.arc(x + 9 + lean, headY + 9, 12, 0.15, Math.PI * 0.95);
  ctx.fill();
  ctx.fillStyle = '#f2c14e';
  ctx.beginPath();
  ctx.ellipse(x + 2 + lean, headY - 12, 27, 7, -0.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x + 2 + lean, headY - 13, 16, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = '#c14b3a';
  const flutter = Math.sin(G.time * 5.2) * 5;
  ctx.beginPath();
  ctx.moveTo(x - 8 + lean, headY + 14);
  ctx.quadraticCurveTo(x - 34, headY + 18 + flutter, x - 46, headY + 30 + flutter * 1.6);
  ctx.quadraticCurveTo(x - 28, headY + 30, x - 6, headY + 24);
  ctx.closePath(); ctx.fill();
  ctx.fillRect(x - 9 + lean, headY + 11, 24, 9);

  // Arms to the rod handle; rod bends toward the tip the rules compute.
  const tip = rodTip(G);
  const handX = x + 34 + lean;
  const handY = deckY - 104 + breathe;
  ctx.strokeStyle = '#25665e';
  ctx.lineWidth = 13;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x + 14 + lean, deckY - 126 + breathe);
  ctx.quadraticCurveTo(x + 34, deckY - 116, handX, handY);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x + 10 + lean, deckY - 120 + breathe);
  ctx.quadraticCurveTo(x + 26, deckY - 100, handX - 12, handY + 12);
  ctx.stroke();
  ctx.fillStyle = '#e8b48c';
  ctx.beginPath(); ctx.arc(handX, handY, 7, 0, Math.PI * 2); ctx.fill();

  ctx.strokeStyle = '#7a4a26';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(handX - 22, handY + 20);
  ctx.quadraticCurveTo(
    (handX + tip.x) / 2, Math.min(handY, tip.y) - 26 + G.rodBend * 34,
    tip.x, tip.y,
  );
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,240,210,0.65)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(handX - 22, handY + 18);
  ctx.quadraticCurveTo((handX + tip.x) / 2, Math.min(handY, tip.y) - 28 + G.rodBend * 34, tip.x, tip.y);
  ctx.stroke();
  // Reel drum.
  ctx.fillStyle = '#c9a227';
  ctx.beginPath(); ctx.arc(handX - 4, handY + 13, 8, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#8a6d14';
  ctx.beginPath(); ctx.arc(handX - 4, handY + 13, 3.4, 0, Math.PI * 2); ctx.fill();
}

function paintLineAndBobber(ctx, G) {
  const tip = rodTip(G);
  let target = null;
  if (G.phase === 'fight' && G.hooked) target = fishScreenPos(G);
  else if (G.bobber) target = { x: G.bobber.x, y: G.bobber.y + (G.bobber.dip || 0) * 7 };
  else if (G.phase === 'title') target = { x: 840, y: ZONES[1].y };
  else if (G.phase === 'card') target = { x: 500, y: VIEW.deckY + 46 };
  if (!target) return;

  const tension = G.phase === 'fight' ? G.fight.tension : 8;
  const sag = clamp(64 - tension * 0.62, 2, 64);
  ctx.strokeStyle = tension > 82 ? 'rgba(255,120,90,0.95)' : 'rgba(245,250,252,0.85)';
  ctx.lineWidth = tension > 60 ? 2.4 : 1.7;
  ctx.beginPath();
  ctx.moveTo(tip.x, tip.y);
  ctx.quadraticCurveTo((tip.x + target.x) / 2, Math.max(tip.y, target.y) + sag, target.x, target.y);
  ctx.stroke();

  if (G.phase !== 'fight' && G.phase !== 'card') {
    const dip = G.bobber ? G.bobber.dip || 0 : 0;
    const bobY = target.y + Math.sin(G.time * 2.4) * 2.4 + dip * 7;
    ctx.fillStyle = '#e8e2d4';
    ctx.beginPath(); ctx.arc(target.x, bobY, 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#d64541';
    ctx.beginPath(); ctx.arc(target.x, bobY, 9, Math.PI, Math.PI * 2); ctx.fill();
    ctx.fillRect(target.x - 1.6, bobY - 17, 3.2, 9);
    ctx.fillStyle = '#ffd94d';
    ctx.beginPath(); ctx.arc(target.x, bobY - 18, 3.6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(230,248,250,0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(target.x, bobY + 8, 17 + Math.sin(G.time * 2.4) * 3, 4.6, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (G.phase === 'bite') {
    const bx = G.bobber.x;
    const by = G.bobber.y - 74 + Math.sin(G.time * 10) * 4;
    const frac = clamp(G.biteTimer / G.biteWindow, 0, 1);
    ctx.fillStyle = 'rgba(255,217,77,0.22)';
    ctx.beginPath(); ctx.arc(bx, by + 8, 34, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ffd94d';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(bx, by + 8, 30, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ffd94d';
    ctx.font = '900 52px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('!', bx, by + 26);
  }
}

function paintAim(ctx, G) {
  if (G.phase !== 'aim' && G.phase !== 'charge') return;
  const zone = ZONES.find((z) => G.aimX >= z.x0 && G.aimX <= z.x1) || ZONES[1];
  const pulse = 1 + Math.sin(G.time * 4) * 0.12;
  ctx.strokeStyle = zone.tint;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(G.aimX, zone.y + 6, 30 * pulse, 9 * pulse, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(G.aimX, zone.y + 6, 15 * pulse, 5 * pulse, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = zone.tint;
  ctx.beginPath();
  ctx.moveTo(G.aimX, zone.y - 16);
  ctx.lineTo(G.aimX - 7, zone.y - 30);
  ctx.lineTo(G.aimX + 7, zone.y - 30);
  ctx.closePath(); ctx.fill();

  if (G.phase === 'charge') {
    // Predicted arc: dotted parabola from rod tip to the landing ring.
    const tip = rodTip(G);
    const landX = predictedLanding(G);
    const landZone = ZONES.find((z) => landX >= z.x0 && landX <= z.x1) || ZONES[2];
    const perfect = G.power >= 68 && G.power <= 84;
    ctx.fillStyle = perfect ? '#ffd94d' : 'rgba(255,255,255,0.75)';
    for (let i = 1; i < 16; i++) {
      const t = i / 16;
      const px = lerp(tip.x, landX, t);
      const py = lerp(tip.y, landZone.y, t) - Math.sin(t * Math.PI) * 150;
      ctx.beginPath();
      ctx.arc(px, py, perfect ? 4 : 3, 0, Math.PI * 2);
      ctx.fill();
    }
    // Power bar with the gold band.
    const bw = 420;
    const bx = 640 - bw / 2;
    const by = 646;
    ctx.fillStyle = 'rgba(10,32,44,0.82)';
    rr(ctx, bx - 14, by - 34, bw + 28, 66, 14); ctx.fill();
    ctx.fillStyle = '#eaf6f8';
    ctx.font = '800 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(perfect ? 'PERFECT — RELEASE!' : 'CAST POWER · release in the gold band', 640, by - 12);
    ctx.fillStyle = '#274b5e';
    rr(ctx, bx, by, bw, 18, 9); ctx.fill();
    ctx.fillStyle = '#ffd94d';
    ctx.fillRect(bx + bw * 0.68, by, bw * 0.16, 18);
    ctx.fillStyle = perfect ? '#ffe97a' : '#7fd4c1';
    rr(ctx, bx, by, bw * (G.power / 100), 18, 9); ctx.fill();
  }
}

function paintFight(ctx, G) {
  if (G.phase !== 'fight') return;
  const f = G.fight;
  const fish = G.hooked;
  const pos = fishScreenPos(G);
  const size = clamp(74 + fish.kg * 9, 80, 210);
  if (!pos.jumping) {
    ctx.strokeStyle = 'rgba(230,248,250,0.4)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(pos.x, fish.zone.y + 6, size * 0.42, 8, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  drawFish(ctx, fish.species, pos.x, pos.y, size, -1, G.time * (f.surge ? 2.6 : 1.4));

  // Fight panel: tension with its sweet zone, distance, stamina, lean cue.
  const pw = 560;
  const px = 640 - pw / 2;
  const py = 574;
  ctx.fillStyle = 'rgba(10,32,44,0.86)';
  rr(ctx, px, py, pw, 112, 16); ctx.fill();
  ctx.strokeStyle = 'rgba(127,212,193,0.5)';
  ctx.lineWidth = 2;
  rr(ctx, px, py, pw, 112, 16); ctx.stroke();

  ctx.fillStyle = '#eaf6f8';
  ctx.font = '800 19px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`Something ${fish.species.rarity >= 4 ? 'heavy' : 'lively'}  ${RARITY_STARS[fish.species.rarity]}`, px + 20, py + 30);
  ctx.font = '700 14px system-ui, sans-serif';
  ctx.fillStyle = '#b8d4de';
  ctx.textAlign = 'right';
  ctx.fillText(f.stamina <= 0 ? 'TIRED — reel it in!' : f.surge ? 'IT SURGES — give line!' : 'Hold to reel · release to ease', px + pw - 20, py + 30);

  const sweet = sweetZone(G);
  const barX = px + 20;
  const barW = pw - 40;
  ctx.fillStyle = '#274b5e';
  rr(ctx, barX, py + 44, barW, 20, 10); ctx.fill();
  ctx.fillStyle = 'rgba(127,212,193,0.55)';
  ctx.fillRect(barX + barW * (sweet.lo / 100), py + 44, barW * ((sweet.hi - sweet.lo) / 100), 20);
  const tColour = f.tension > 86 ? '#ff6b4a' : f.tension >= sweet.lo && f.tension <= sweet.hi ? '#7fe8a8' : '#f2c14e';
  ctx.fillStyle = tColour;
  rr(ctx, barX, py + 44, barW * clamp(f.tension / 100, 0, 1), 20, 10); ctx.fill();
  ctx.fillStyle = '#0d2634';
  ctx.font = '900 14px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`TENSION ${Math.round(f.tension)}`, 640, py + 59);

  // Distance + stamina mini-bars.
  ctx.fillStyle = '#274b5e';
  rr(ctx, barX, py + 76, barW * 0.62, 12, 6); ctx.fill();
  ctx.fillStyle = '#7fd4c1';
  rr(ctx, barX, py + 76, barW * 0.62 * clamp(1 - f.dist / 112, 0, 1), 12, 6); ctx.fill();
  ctx.fillStyle = '#274b5e';
  rr(ctx, barX + barW * 0.66, py + 76, barW * 0.34, 12, 6); ctx.fill();
  ctx.fillStyle = '#ef7d54';
  rr(ctx, barX + barW * 0.66, py + 76, barW * 0.34 * clamp(f.stamina / f.maxStamina, 0, 1), 12, 6); ctx.fill();
  ctx.fillStyle = '#b8d4de';
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('DISTANCE TO PIER', barX, py + 104);
  ctx.fillText('FISH STAMINA', barX + barW * 0.66, py + 104);

  if (f.lean !== 0) {
    const label = f.lean < 0 ? '◀ LEAN A — with the drag' : 'LEAN D — with the drag ▶';
    ctx.font = '900 26px system-ui, sans-serif';
    const tw = ctx.measureText(label).width;
    ctx.fillStyle = 'rgba(255,217,77,0.92)';
    rr(ctx, 640 - tw / 2 - 18, 96, tw + 36, 44, 22); ctx.fill();
    ctx.fillStyle = '#4a3220';
    ctx.textAlign = 'center';
    ctx.fillText(label, 640, 126);
  }
}

function paintWeatherFx(ctx, G) {
  if (G.weather.rain) {
    ctx.strokeStyle = 'rgba(210,235,245,0.5)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 90; i++) {
      const rx = (STARS[i] * 1400 + G.time * 260) % 1400 - 60;
      const ry = (STARS[(i + 40) % 90] * 760 + G.time * 620) % 760;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 7, ry + 22);
      ctx.stroke();
    }
  }
  if (G.weather.fog > 0) {
    for (let i = 0; i < 4; i++) {
      const fy = 300 + i * 62 + Math.sin(G.time * 0.4 + i * 2) * 10;
      const grad = ctx.createLinearGradient(0, fy - 30, 0, fy + 30);
      grad.addColorStop(0, 'rgba(240,220,200,0)');
      grad.addColorStop(0.5, `rgba(240,220,200,${0.16 * G.weather.fog})`);
      grad.addColorStop(1, 'rgba(240,220,200,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, fy - 30, W, 60);
    }
  }
}

function paintHud(ctx, G) {
  ctx.fillStyle = 'rgba(10,32,44,0.82)';
  rr(ctx, 16, 14, 1248, 54, 16); ctx.fill();
  ctx.strokeStyle = 'rgba(127,212,193,0.35)';
  ctx.lineWidth = 1.6;
  rr(ctx, 16, 14, 1248, 54, 16); ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffe9a8';
  ctx.font = '900 21px Georgia, serif';
  ctx.fillText('EMBER TIDE', 36, 48);
  ctx.fillStyle = '#eaf6f8';
  ctx.font = '800 18px system-ui, sans-serif';
  ctx.fillText(`Day ${G.day} · ${clockLabel(G.clockMin)}${isDusk(G) ? ' · golden hour' : ''} · ${G.weather.name}`, 210, 48);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd94d';
  ctx.font = '900 21px system-ui, sans-serif';
  ctx.fillText(`🪙 ${G.coins}c`, 648, 48);
  ctx.fillStyle = '#eaf6f8';
  ctx.fillText(`🐟 ${G.catchesToday.length} caught`, 782, 48);
  ctx.fillStyle = '#9fe8c0';
  ctx.fillText(`Worth ${G.worthToday}c`, 918, 48);

  const b = bait(G);
  ctx.textAlign = 'right';
  ctx.fillStyle = b.colour;
  ctx.font = '800 17px system-ui, sans-serif';
  const stock = b.id === 'worm' ? '∞' : `×${G.baitStock[b.id]}`;
  ctx.fillText(`${b.name} ${stock} [Q/E]`, 1244, 48);

  // Errand noticeboard, small under the HUD on the left.
  if ((G.phase === 'aim' || G.phase === 'charge') && !G.overlay) {
    ctx.fillStyle = 'rgba(10,32,44,0.68)';
    rr(ctx, 16, 78, 330, 30 + G.errands.length * 24, 12); ctx.fill();
    ctx.fillStyle = '#ffd94d';
    ctx.font = '800 14px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('📌 NOTICEBOARD ERRANDS', 30, 100);
    ctx.font = '600 14.5px system-ui, sans-serif';
    G.errands.forEach((e, i) => {
      ctx.fillStyle = e.done ? '#9fe8c0' : '#eaf6f8';
      const prog = e.kind === 'heavy'
        ? `${Math.min(e.progress, e.target).toFixed(1)}/${e.target}kg`
        : `${Math.min(e.progress, e.target)}/${e.target}`;
      ctx.fillText(`${e.done ? '✓' : '•'} ${e.label} (${prog}) +${e.reward}c`, 30, 126 + i * 24);
    });
  }

  // Context hint bar.
  const hints = {
    title: '',
    aim: 'A/D or mouse — aim · HOLD Space/click — charge cast · Q/E bait · B shop · L log · H help',
    charge: 'Release in the gold band for a perfect cast',
    flight: '…',
    wait: 'Wait for the golden ! — striking at a nibble spooks the fish',
    bite: 'STRIKE! Space / click — now!',
    fight: '',
    card: 'Space / click — back to the pier',
    dayEnd: 'Enter — start tomorrow',
  };
  if (hints[G.phase] && !G.overlay) {
    ctx.fillStyle = 'rgba(10,32,44,0.78)';
    ctx.font = '700 16px system-ui, sans-serif';
    const tw = ctx.measureText(hints[G.phase]).width;
    rr(ctx, 640 - tw / 2 - 18, 676, tw + 36, 34, 17); ctx.fill();
    ctx.fillStyle = '#eaf6f8';
    ctx.textAlign = 'center';
    ctx.fillText(hints[G.phase], 640, 698);
  }

  if (G.message && G.time < G.message.until) {
    ctx.font = '800 19px system-ui, sans-serif';
    const tw = ctx.measureText(G.message.text).width;
    ctx.fillStyle = G.message.tone === 'bad' ? 'rgba(120,40,30,0.9)'
      : G.message.tone === 'good' ? 'rgba(24,84,56,0.9)' : 'rgba(10,32,44,0.9)';
    rr(ctx, 640 - tw / 2 - 20, 78, tw + 40, 40, 20); ctx.fill();
    ctx.fillStyle = '#fff7e0';
    ctx.textAlign = 'center';
    ctx.fillText(G.message.text, 640, 104);
  }

  for (const f of G.floaters) {
    ctx.globalAlpha = clamp(1.6 - f.age, 0, 1);
    ctx.fillStyle = f.colour;
    ctx.font = '900 21px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(f.text, f.x, f.y - f.age * 42);
  }
  ctx.globalAlpha = 1;
}

// --- overlays ------------------------------------------------------------------

function panel(ctx, x, y, w, h, title) {
  ctx.fillStyle = 'rgba(8,26,38,0.55)';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#12303f';
  rr(ctx, x, y, w, h, 20); ctx.fill();
  ctx.strokeStyle = '#7fd4c1';
  ctx.lineWidth = 2.5;
  rr(ctx, x, y, w, h, 20); ctx.stroke();
  if (title) {
    ctx.fillStyle = '#ffe9a8';
    ctx.font = '900 30px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, x + w / 2, y + 46);
  }
}

function paintTitle(ctx, G) {
  ctx.fillStyle = 'rgba(8,26,38,0.34)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(10,32,44,0.72)';
  rr(ctx, 468, 92, 712, 252, 24); ctx.fill();
  ctx.strokeStyle = 'rgba(255,217,77,0.65)';
  ctx.lineWidth = 2.5;
  rr(ctx, 468, 92, 712, 252, 24); ctx.stroke();
  ctx.fillStyle = '#ffd94d';
  ctx.font = '900 72px Georgia, serif';
  ctx.fillText('EMBER TIDE', 824, 178);
  ctx.fillStyle = '#eaf6f8';
  ctx.font = 'italic 700 27px Georgia, serif';
  ctx.fillText('— Lantern Pier —', 824, 220);
  ctx.font = '600 18.5px system-ui, sans-serif';
  ctx.fillStyle = '#cfe8ee';
  ctx.fillText('Aim for a spot, land the cast in the gold, strike on the !,', 824, 258);
  ctx.fillText('then read the fish: reel in the sweet zone, lean with its drag.', 824, 284);
  ctx.fillStyle = '#9fe8c0';
  ctx.font = '900 22px system-ui, sans-serif';
  const pulse = 0.75 + Math.sin(G.time * 3.4) * 0.25;
  ctx.globalAlpha = pulse;
  ctx.fillText('Click or press Enter to fish', 824, 326);
  ctx.globalAlpha = 1;
  ctx.fillStyle = 'rgba(10,32,44,0.78)';
  rr(ctx, 240, 622, 800, 72, 16); ctx.fill();
  ctx.fillStyle = '#eaf6f8';
  ctx.font = '700 16.5px system-ui, sans-serif';
  ctx.fillText('A/D aim · hold Space to charge · Q/E bait · B shop · L journal · H help · M mute', 640, 652);
  ctx.fillStyle = '#b8d4de';
  ctx.font = '600 15px system-ui, sans-serif';
  ctx.fillText('Three spots, ten species, one golden hour. The deep keeps an ember lit.', 640, 678);
}

function paintShop(ctx, G) {
  panel(ctx, 330, 92, 620, 540, '⚓ Pier Shop');
  ctx.fillStyle = '#ffd94d';
  ctx.font = '900 20px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`🪙 ${G.coins}c`, 640, 140);
  const rows = shopRows(G);
  rows.forEach((row, i) => {
    const y = 162 + i * 60;
    const selected = i === G.shopRow;
    ctx.fillStyle = selected ? 'rgba(127,212,193,0.24)' : 'rgba(255,255,255,0.05)';
    rr(ctx, 362, y, 556, 52, 12); ctx.fill();
    if (selected) {
      ctx.strokeStyle = '#7fd4c1'; ctx.lineWidth = 2;
      rr(ctx, 362, y, 556, 52, 12); ctx.stroke();
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = '#eaf6f8';
    ctx.font = '800 18px system-ui, sans-serif';
    ctx.fillText(row.name, 384, y + 24);
    ctx.fillStyle = '#b8d4de';
    ctx.font = '600 14px system-ui, sans-serif';
    ctx.fillText(row.detail + (row.owned !== null ? ` · tier ${row.owned}/3` : ''), 384, y + 44);
    ctx.textAlign = 'right';
    ctx.font = '900 19px system-ui, sans-serif';
    ctx.fillStyle = row.price === null ? '#9fe8c0' : G.coins >= row.price ? '#ffd94d' : '#ff9a7a';
    ctx.fillText(row.price === null ? 'MAX' : `${row.price}c`, 896, y + 33);
  });
  ctx.fillStyle = '#b8d4de';
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('↑/↓ choose · Enter buy · B / Esc close', 640, 614);
}

function paintLog(ctx, G) {
  panel(ctx, 120, 78, 1040, 564, '📖 Angler’s Journal');
  // Species grid, silhouettes for the undiscovered.
  SPECIES.forEach((s, i) => {
    const col = i % 5;
    const row = Math.floor(i / 5);
    const x = 152 + col * 152;
    const y = 140 + row * 168;
    const known = G.journal[s.id];
    ctx.fillStyle = known ? 'rgba(127,212,193,0.14)' : 'rgba(255,255,255,0.05)';
    rr(ctx, x, y, 140, 154, 14); ctx.fill();
    drawFish(ctx, s, x + 70, y + 52, 104, 1, 0.12, !known);
    ctx.textAlign = 'center';
    ctx.fillStyle = known ? '#eaf6f8' : '#7d97a5';
    ctx.font = '800 15.5px system-ui, sans-serif';
    ctx.fillText(known ? s.name : '? ? ?', x + 70, y + 102);
    ctx.fillStyle = '#ffd94d';
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.fillText(RARITY_STARS[s.rarity], x + 70, y + 122);
    ctx.fillStyle = '#b8d4de';
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.fillText(known ? `×${known.count} · best ${known.bestKg.toFixed(2)}kg` : 'not yet landed', x + 70, y + 142);
  });
  // Today's ledger.
  const lx = 936;
  ctx.fillStyle = 'rgba(255,217,77,0.12)';
  rr(ctx, lx, 140, 196, 322, 14); ctx.fill();
  ctx.fillStyle = '#ffe9a8';
  ctx.font = '900 18px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(`Day ${G.day} ledger`, lx + 98, 170);
  ctx.font = '600 14.5px system-ui, sans-serif';
  const recent = G.catchesToday.slice(-9);
  recent.forEach((c, i) => {
    ctx.fillStyle = '#eaf6f8';
    ctx.textAlign = 'left';
    ctx.fillText(c.species.name, lx + 14, 200 + i * 26);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#9fe8c0';
    ctx.fillText(`${c.value}c`, lx + 182, 200 + i * 26);
  });
  if (!recent.length) {
    ctx.fillStyle = '#b8d4de';
    ctx.textAlign = 'center';
    ctx.fillText('No catches yet today.', lx + 98, 220);
  }
  ctx.strokeStyle = 'rgba(255,217,77,0.5)';
  ctx.beginPath(); ctx.moveTo(lx + 14, 428); ctx.lineTo(lx + 182, 428); ctx.stroke();
  ctx.fillStyle = '#ffd94d';
  ctx.font = '900 16.5px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${G.catchesToday.length} caught · worth ${G.worthToday}c`, lx + 98, 454);
  ctx.fillStyle = '#b8d4de';
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.fillText('L / Esc — back to the pier', 640, 618);
}

function paintHelp(ctx) {
  panel(ctx, 300, 92, 680, 540, 'How to fish Lantern Pier');
  const lines = [
    ['Aim', 'A/D or mouse. Shallows are kind, the Reef is rich,'],
    ['', 'the Ember Deep holds legends — and long fights.'],
    ['Cast', 'Hold Space/click to charge, release in the gold band'],
    ['', 'for a perfect cast: rarer fish, +10% value.'],
    ['Strike', 'Nibbles tease; the golden ! is the bite. Strike then.'],
    ['Fight', 'Hold to reel, release to bleed tension. The green'],
    ['', 'sweet zone drains stamina fastest. Lean A/D WITH'],
    ['', 'the drag arrow; fighting it spikes the meter.'],
    ['Lose', 'Tension 100 snaps the line. Distance 112 escapes.'],
    ['Day', '06:00–19:30. Weather and golden hour bend the odds.'],
    ['', 'Bait, gear and errands turn a good day into a great one.'],
    ['Keys', 'Q/E bait · B shop · L journal · P pause · M mute'],
  ];
  ctx.textAlign = 'left';
  lines.forEach(([head, body], i) => {
    const y = 172 + i * 36;
    ctx.fillStyle = '#ffd94d';
    ctx.font = '900 18px system-ui, sans-serif';
    ctx.fillText(head, 348, y);
    ctx.fillStyle = '#eaf6f8';
    ctx.font = '600 17.5px system-ui, sans-serif';
    ctx.fillText(body, 448, y);
  });
  ctx.fillStyle = '#b8d4de';
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('H / Esc — close', 640, 608);
}

function paintCard(ctx, G) {
  const c = G.lastCatch;
  if (!c) return;
  const x = 742;
  const y = 118;
  const w = 452;
  const h = 420;
  ctx.fillStyle = 'rgba(18,48,63,0.94)';
  rr(ctx, x, y, w, h, 22); ctx.fill();
  ctx.strokeStyle = c.species.rarity >= 4 ? '#ffd94d' : '#7fd4c1';
  ctx.lineWidth = 3;
  rr(ctx, x, y, w, h, 22); ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#9fe8c0';
  ctx.font = '900 19px system-ui, sans-serif';
  ctx.fillText(c.newSpecies ? '✦ NEW SPECIES ✦' : `CATCH #${c.number} TODAY`, x + w / 2, y + 40);
  // Water tank backdrop for the portrait.
  const tank = ctx.createLinearGradient(0, y + 58, 0, y + 208);
  tank.addColorStop(0, '#2e7d94');
  tank.addColorStop(1, '#14455c');
  ctx.fillStyle = tank;
  rr(ctx, x + 26, y + 58, w - 52, 150, 16); ctx.fill();
  drawFish(ctx, c.species, x + w / 2, y + 134, clamp(180 + c.kg * 13, 190, 272), 1, G.time * 1.2);
  ctx.fillStyle = '#ffe9a8';
  ctx.font = '900 38px Georgia, serif';
  ctx.fillText(c.species.name, x + w / 2, y + 258);
  ctx.fillStyle = '#ffd94d';
  ctx.font = '800 19px system-ui, sans-serif';
  ctx.fillText(`${RARITY_STARS[c.species.rarity]} ${RARITY_NAME[c.species.rarity]} · ${c.zone.name}`, x + w / 2, y + 288);
  ctx.fillStyle = '#eaf6f8';
  ctx.font = '800 24px system-ui, sans-serif';
  ctx.fillText(`${c.kg.toFixed(2)} kg   ·   +${c.value}c`, x + w / 2, y + 326);
  ctx.fillStyle = '#b8d4de';
  ctx.font = 'italic 600 16px Georgia, serif';
  ctx.fillText(c.species.note, x + w / 2, y + 356);
  ctx.fillStyle = '#9fe8c0';
  ctx.font = '800 17px system-ui, sans-serif';
  ctx.fillText(`${G.catchesToday.length} caught today · day's worth ${G.worthToday}c`, x + w / 2, y + 390);
}

function paintDayEnd(ctx, G) {
  panel(ctx, 340, 110, 600, 500, `Day ${G.day} — the lanterns dim`);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd94d';
  ctx.font = '900 110px Georgia, serif';
  ctx.fillText(G.grade || 'D', 640, 300);
  ctx.fillStyle = '#eaf6f8';
  ctx.font = '800 22px system-ui, sans-serif';
  ctx.fillText(`${G.catchesToday.length} fish landed · day's worth ${G.worthToday}c`, 640, 352);
  const best = G.catchesToday.reduce((a, c) => (!a || c.value > a.value ? c : a), null);
  ctx.font = '600 18px system-ui, sans-serif';
  ctx.fillStyle = '#cfe8ee';
  ctx.fillText(best ? `Best catch: ${best.species.name}, ${best.kg.toFixed(2)} kg (${best.value}c)` : 'The bucket stayed empty. Tomorrow bites back.', 640, 388);
  ctx.fillText(`Perfect casts ${G.stats.perfect} · snapped ${G.stats.snapped} · escaped ${G.stats.escaped}`, 640, 420);
  ctx.fillText(`Coins ${G.coins}c · journal ${Object.keys(G.journal).length}/10 species`, 640, 452);
  ctx.fillStyle = '#9fe8c0';
  ctx.font = '900 21px system-ui, sans-serif';
  ctx.fillText('Enter — tomorrow on Lantern Pier', 640, 520);
  ctx.fillStyle = '#b8d4de';
  ctx.font = '600 15px system-ui, sans-serif';
  ctx.fillText('Coins, gear, bait and journal carry over.', 640, 550);
}

// --- frame ---------------------------------------------------------------------

export function paint(ctx, G) {
  const pal = paletteAt(G.clockMin);
  ctx.save();
  if (G.shake > 0) {
    ctx.translate((Math.random() - 0.5) * G.shake * 7, (Math.random() - 0.5) * G.shake * 5);
  }
  paintSky(ctx, G, pal);
  paintSea(ctx, G, pal);
  paintAim(ctx, G);
  // Ripples under the bobber and splashes.
  for (const r of G.ripples) {
    ctx.strokeStyle = `rgba(230,248,250,${0.55 * (1 - r.age / 1.6)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(r.x, r.y, r.size + r.age * 34, (r.size + r.age * 34) * 0.28, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  paintPier(ctx, G);
  paintFisher(ctx, G);
  paintLineAndBobber(ctx, G);
  paintFight(ctx, G);
  for (const p of G.particles) {
    ctx.globalAlpha = clamp(1 - p.age / p.life, 0, 1);
    ctx.fillStyle = p.colour;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  paintWeatherFx(ctx, G);
  ctx.restore();

  if (G.phase === 'title') paintTitle(ctx, G);
  else paintHud(ctx, G);
  if (G.phase === 'card') paintCard(ctx, G);
  if (G.phase === 'dayEnd') paintDayEnd(ctx, G);
  if (G.overlay === 'shop') paintShop(ctx, G);
  else if (G.overlay === 'log') paintLog(ctx, G);
  else if (G.overlay === 'help') paintHelp(ctx);
  else if (G.overlay === 'pause') {
    panel(ctx, 440, 240, 400, 220, 'Paused');
    ctx.fillStyle = '#eaf6f8';
    ctx.font = '700 18px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('The tide waits for no one —', 640, 340);
    ctx.fillText('except, briefly, for you.', 640, 368);
    ctx.fillStyle = '#9fe8c0';
    ctx.font = '900 19px system-ui, sans-serif';
    ctx.fillText('P / Esc — resume', 640, 418);
  }
}

export { BAITS };
