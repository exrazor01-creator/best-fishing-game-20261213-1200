// Capture the four dossier screenshots from the staged ?shot= scenes.
// Real renders of the game's own canvas at 1280×720, JPEG, each held
// under the 256 KiB cap by stepping quality down if a frame runs fat.
// Serve first:  node serve.ts --port 8094   then   node take-shots.mjs

import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('../shot-tool/node_modules/playwright');

const BASE = process.env.GAME_URL || 'http://localhost:8094';
const here = fileURLToPath(new URL('.', import.meta.url));
const shots = [
  ['1-start.jpg', 'start'],
  ['2-reel.jpg', 'reel'],
  ['3-log.jpg', 'log'],
  ['4-catch.jpg', 'catch'],
];

mkdirSync(join(here, 'screenshots'), { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
page.on('pageerror', (err) => errors.push(String(err)));

for (const [name, scene] of shots) {
  await page.goto(`${BASE}/?shot=${scene}&seed=7`);
  await page.waitForFunction(() => window.__shotReady === true, null, { timeout: 15000 });
  await page.waitForTimeout(650); // let a few frames paint the staged state
  let buffer = null;
  for (const quality of [86, 78, 68, 56]) {
    buffer = await page.screenshot({ type: 'jpeg', quality });
    if (buffer.length <= 262144) break;
  }
  writeFileSync(join(here, 'screenshots', name), buffer);
  console.log(`${name}: ${buffer.length} bytes`);
}
await browser.close();
console.log(errors.length ? `console errors: ${errors.join(' | ')}` : '0 console errors');
process.exit(errors.length ? 1 : 0);
