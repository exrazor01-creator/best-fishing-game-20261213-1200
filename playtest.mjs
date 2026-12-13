// Headless playtest for Ember Tide: real keyboard/mouse through the whole
// loop — title, aim, charge cast, bite, hook, tension fight to a counted
// catch, bait, shop, journal, help, pause, mouse cast, day end, tomorrow.
// Serve first:  node serve.ts --port 8094   then   node playtest.mjs
// Waits poll game state (window.__game), never fixed frame counts, so a
// slow headless renderer cannot flake the run.

import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('../shot-tool/node_modules/playwright');

const BASE = process.env.GAME_URL || 'http://localhost:8094';
let passed = 0;
let failed = 0;
const errors = [];

function check(name, ok, detail = '') {
  if (ok) { passed++; console.log(`PASS ${name}`); }
  else { failed++; console.log(`FAIL ${name} ${detail}`); }
}

const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
page.on('pageerror', (err) => errors.push(String(err)));

const state = (expr) => page.evaluate(new Function('G', `return (${expr});`), undefined).catch(() => null);
const evalG = (fn) => page.evaluate(fn);
async function waitFor(label, fn, timeout = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (await evalG(fn)) return true;
    await page.waitForTimeout(90);
  }
  console.log(`TIMEOUT waiting: ${label}`);
  return false;
}

await page.goto(`${BASE}/?seed=4242`);
await waitFor('boot', () => !!window.__game);
check('title phase', await evalG(() => window.__game.phase === 'title'));

// Start by clicking, like a player.
await page.mouse.click(640, 400);
await page.waitForTimeout(250);
check('click starts the day', await evalG(() => window.__game.phase === 'aim'));

// Aim with A/D.
const aim0 = await evalG(() => window.__game.aimX);
await page.keyboard.down('d');
await page.waitForTimeout(450);
await page.keyboard.up('d');
const aim1 = await evalG(() => window.__game.aimX);
check('D moves aim right', aim1 > aim0, `${aim0} -> ${aim1}`);
await page.keyboard.down('a');
await page.waitForTimeout(300);
await page.keyboard.up('a');
check('A moves aim left', (await evalG(() => window.__game.aimX)) < aim1);

// Charge a cast into the deep and release in/near the gold band.
await evalG(() => { window.__game.aimX = 1090; });
await page.keyboard.down(' ');
await waitFor('power in gold band', () => window.__game.power >= 70, 8000);
await page.keyboard.up(' ');
check('release casts', await waitFor('flight/wait', () =>
  ['flight', 'wait'].includes(window.__game.phase), 5000));
check('bobber settles in a zone', await waitFor('wait phase', () =>
  window.__game.phase === 'wait' && !!window.__game.bobber.zone, 6000));

// Real bite, then strike.
check('bite arrives', await waitFor('bite', () => window.__game.phase === 'bite', 25000));
await page.keyboard.press(' ');
check('strike hooks the fish', await evalG(() => window.__game.phase === 'fight'));

// Fight autopilot: reel while tension is safe, ease near the top, lean
// with the drag — the same reading a player does.
const fightStart = Date.now();
let holding = false;
let landed = false;
while (Date.now() - fightStart < 90000) {
  const snap = await evalG(() => {
    const G = window.__game;
    return {
      phase: G.phase,
      tension: G.fight ? G.fight.tension : 0,
      lean: G.fight ? G.fight.lean : 0,
      dist: G.fight ? G.fight.dist : 0,
    };
  });
  if (snap.phase === 'card') { landed = true; break; }
  if (snap.phase !== 'fight') break;
  const wantHold = snap.tension < 74;
  if (wantHold && !holding) { await page.keyboard.down(' '); holding = true; }
  if (!wantHold && holding) { await page.keyboard.up(' '); holding = false; }
  await page.keyboard.up('a').catch(() => {});
  await page.keyboard.up('d').catch(() => {});
  if (snap.lean < 0) await page.keyboard.down('a');
  if (snap.lean > 0) await page.keyboard.down('d');
  await page.waitForTimeout(110);
}
if (holding) await page.keyboard.up(' ');
await page.keyboard.up('a').catch(() => {});
await page.keyboard.up('d').catch(() => {});
check('fight lands the fish', landed);
const catchInfo = await evalG(() => {
  const G = window.__game;
  return {
    count: G.catchesToday.length,
    worth: G.worthToday,
    name: G.lastCatch ? G.lastCatch.species.name : null,
    coins: G.coins,
  };
});
check('catch is counted', catchInfo.count === 1, JSON.stringify(catchInfo));
check('catch has worth and a name', catchInfo.worth > 0 && !!catchInfo.name, JSON.stringify(catchInfo));
await page.keyboard.press(' ');
await page.waitForTimeout(200);
check('card dismisses to aim', await evalG(() => window.__game.phase === 'aim'));

// Bait cycling (shrimp in stock).
await page.keyboard.press('e');
await page.waitForTimeout(150);
check('E cycles bait', await evalG(() => window.__game.baitIndex === 1));

// Shop: open, buy shrimp pack (first row), close.
const shrimp0 = await evalG(() => window.__game.baitStock.shrimp);
await page.keyboard.press('b');
await page.waitForTimeout(200);
check('shop opens', await evalG(() => window.__game.overlay === 'shop'));
await page.keyboard.press('Enter');
await page.waitForTimeout(200);
check('shop buy adds bait', (await evalG(() => window.__game.baitStock.shrimp)) === shrimp0 + 5);
await page.keyboard.press('b');
await page.waitForTimeout(150);
check('shop closes', await evalG(() => window.__game.overlay === null));

// Journal, help, pause.
await page.keyboard.press('l');
await page.waitForTimeout(200);
check('journal opens', await evalG(() => window.__game.overlay === 'log'));
await page.keyboard.press('l');
await page.keyboard.press('h');
await page.waitForTimeout(200);
check('help opens', await evalG(() => window.__game.overlay === 'help'));
await page.keyboard.press('Escape');
await page.keyboard.press('p');
await page.waitForTimeout(200);
check('pause opens', await evalG(() => window.__game.overlay === 'pause'));
await page.keyboard.press('p');
await page.waitForTimeout(150);

// Mouse cast: hold and release over the reef.
await page.mouse.move(840, 520);
await page.mouse.down();
await waitFor('mouse charge', () => window.__game.power >= 60, 8000);
await page.mouse.up();
check('mouse cast flies', await waitFor('mouse flight', () =>
  ['flight', 'wait'].includes(window.__game.phase), 5000));
// Reel it back in by striking early at a nibble, then jump to day end.
await waitFor('wait again', () => window.__game.phase === 'wait', 6000);
await page.keyboard.press(' ');
await page.waitForTimeout(250);
check('early strike spooks back to aim', await evalG(() => window.__game.phase === 'aim'));

// Day end + tomorrow (clock nudged; the grade path is the real one).
await evalG(() => { window.__game.clockMin = 1171; });
check('day ends with a grade', await waitFor('dayEnd', () =>
  window.__game.phase === 'dayEnd' && !!window.__game.grade, 6000));
await page.keyboard.press('Enter');
await page.waitForTimeout(300);
const tomorrow = await evalG(() => ({
  day: window.__game.day, phase: window.__game.phase,
  catches: window.__game.catchesToday.length, coins: window.__game.coins,
}));
check('tomorrow starts fresh, coins kept', tomorrow.day === 2 && tomorrow.phase === 'aim'
  && tomorrow.catches === 0 && tomorrow.coins > 0, JSON.stringify(tomorrow));

check('zero console errors', errors.length === 0, errors.join(' | '));
console.log(`\n${passed}/${passed + failed} PASS, ${errors.length} console errors`);
await browser.close();
process.exit(failed ? 1 : 0);
