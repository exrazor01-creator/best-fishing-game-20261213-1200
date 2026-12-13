// Boot, input and the frame loop for Ember Tide — Lantern Pier.
//
// Keyboard and mouse share one `input` record that state.js reads:
// hold (Space or mouse button) charges the cast and reels the fight,
// A/D aim and lean, Q/E cycle bait, B/L/H/P/M open shop, journal, help,
// pause and mute. The canvas is a fixed 1280×720 stage scaled to fit.

import { VIEW } from './tables.js';
import {
  beginCharge, buyRow, cycleBait, dismissCard, hookAttempt, newGame,
  nextDay, releaseCast, shopRows, update,
} from './state.js';
import { paint } from './paint.js';
import { stageScene } from './scenes.js';
import { audioTick, setMuted, sfx, unlockAudio } from './sound.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = VIEW.w;
canvas.height = VIEW.h;

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed')) || 20261213;
const G = newGame(seed);
const shot = params.get('shot');
if (shot) stageScene(G, shot);

const input = { left: false, right: false, hold: false, mouseX: null, mouseMoved: false };
let holdSource = null; // 'key' | 'mouse' — whichever started the current hold

function fitCanvas() {
  const scale = Math.min(innerWidth / VIEW.w, innerHeight / VIEW.h);
  canvas.style.width = `${Math.floor(VIEW.w * scale)}px`;
  canvas.style.height = `${Math.floor(VIEW.h * scale)}px`;
}
addEventListener('resize', fitCanvas);
fitCanvas();

function pressAction() {
  unlockAudio();
  if (G.overlay) return;
  if (G.phase === 'title') {
    G.phase = 'aim';
    sfx.ui();
  } else if (G.phase === 'aim') {
    beginCharge(G);
  } else if (G.phase === 'wait' || G.phase === 'bite') {
    hookAttempt(G);
  } else if (G.phase === 'card') {
    dismissCard(G);
  } else if (G.phase === 'dayEnd') {
    nextDay(G);
  }
}

function releaseAction() {
  if (G.phase === 'charge') releaseCast(G);
}

function toggleOverlay(name) {
  if (G.phase === 'title' || G.phase === 'dayEnd') return;
  G.overlay = G.overlay === name ? null : name;
  sfx.ui();
}

addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) event.preventDefault();
  if (event.repeat) return;
  unlockAudio();

  if (key === 'a' || key === 'arrowleft') input.left = true;
  if (key === 'd' || key === 'arrowright') input.right = true;

  if (G.overlay === 'shop') {
    const rows = shopRows(G).length;
    if (key === 'arrowup' || key === 'w') { G.shopRow = (G.shopRow + rows - 1) % rows; sfx.ui(); }
    if (key === 'arrowdown' || key === 's') { G.shopRow = (G.shopRow + 1) % rows; sfx.ui(); }
    if (key === 'enter' || key === ' ') buyRow(G, G.shopRow);
    if (key === 'b' || key === 'escape') toggleOverlay('shop');
    return;
  }
  if (G.overlay) {
    if (key === 'escape' || key === 'p' || key === 'l' || key === 'h') G.overlay = null;
    return;
  }

  switch (key) {
    case ' ':
      if (!input.hold) { input.hold = true; holdSource = 'key'; pressAction(); }
      break;
    case 'enter':
      if (G.phase === 'title' || G.phase === 'dayEnd' || G.phase === 'card') pressAction();
      break;
    case 'q': cycleBait(G, -1); break;
    case 'e': cycleBait(G, 1); break;
    case 'b': if (G.phase === 'aim') toggleOverlay('shop'); break;
    case 'l': if (G.phase === 'aim') toggleOverlay('log'); break;
    case 'h': toggleOverlay('help'); break;
    case 'p': case 'escape': toggleOverlay('pause'); break;
    case 'm': setMuted(!window.__muted); window.__muted = !window.__muted; break;
    default: break;
  }
});

addEventListener('keyup', (event) => {
  const key = event.key.toLowerCase();
  if (key === 'a' || key === 'arrowleft') input.left = false;
  if (key === 'd' || key === 'arrowright') input.right = false;
  if (key === ' ' && holdSource === 'key') {
    input.hold = false;
    holdSource = null;
    releaseAction();
  }
});

function canvasPos(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * VIEW.w,
    y: ((event.clientY - rect.top) / rect.height) * VIEW.h,
  };
}

canvas.addEventListener('mousemove', (event) => {
  input.mouseX = canvasPos(event).x;
  input.mouseMoved = true;
});

canvas.addEventListener('mousedown', (event) => {
  unlockAudio();
  const pos = canvasPos(event);
  input.mouseX = pos.x;
  if (G.overlay === 'shop') {
    // Shop rows are 60px apart starting at y=162 (see paint.js).
    const row = Math.floor((pos.y - 162) / 60);
    if (row >= 0 && row < shopRows(G).length && pos.x > 362 && pos.x < 918) {
      if (row === G.shopRow) buyRow(G, row);
      else { G.shopRow = row; sfx.ui(); }
    }
    return;
  }
  if (G.overlay) { G.overlay = null; return; }
  if (!input.hold) {
    input.hold = true;
    holdSource = 'mouse';
    pressAction();
  }
});

addEventListener('mouseup', () => {
  if (holdSource === 'mouse') {
    input.hold = false;
    holdSource = null;
    releaseAction();
  }
});

// Playtest/screenshot hooks: the live state, readable from the console.
window.__game = G;
window.__input = input;

let last = performance.now();
function frame(now) {
  // Clamp dt so a slow machine (or a background tab) slows the day down
  // instead of teleporting the clock and the fight.
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  update(G, input, dt);
  input.mouseMoved = false;
  audioTick(dt, G.phase !== 'title' && !G.overlay);
  paint(ctx, G);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
