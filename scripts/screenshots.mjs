// Regenerates the README screenshots from a real session.
//
// Usage:
//   npm i --no-save playwright
//   npx playwright install chromium
//   npm run dev                     # in another terminal
//   node scripts/screenshots.mjs
//
// The demo measurement is a real Sennheiser HD 600 capture from oratory1990 via
// AutoEQ (MIT). Nothing here is mocked: the script imports the CSV, runs the
// auto-fit, saves a profile, then captures each tab and the exported graph.

import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  console.error(
    'Playwright is not installed. Run:\n' +
      '  npm i --no-save playwright\n' +
      '  npx playwright install chromium\n',
  );
  process.exit(1);
}

const APP_URL = process.env.APP_URL ?? 'http://localhost:5173/';
const OUT_DIR = resolve('docs/screenshots');
const MEASUREMENT = resolve('docs/demo/sennheiser-hd600.csv');

await mkdir(OUT_DIR, { recursive: true });

const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL ?? undefined });
const context = await browser.newContext({
  viewport: { width: 1600, height: 1000 },
  deviceScaleFactor: 1,
  colorScheme: 'dark',
});
const page = await context.newPage();

const errors = [];
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(`console: ${message.text()}`);
});
page.on('pageerror', (error) => errors.push(`page: ${String(error)}`));

async function shoot(name, options = {}) {
  const path = resolve(OUT_DIR, name);
  await page.screenshot({ path, ...options });
  console.log(`wrote ${path}`);
}

await page.goto(APP_URL, { waitUntil: 'load' });

// Name the curve and give it a device identity.
await page.getByRole('tab', { name: 'Profile' }).click();
await page.getByLabel('Profile name').fill('Sennheiser HD 600');
await page.getByLabel('Headphone model').fill('Sennheiser HD 600');

// Import the measurement and fit a correction against the default target.
await page.getByRole('tab', { name: 'Measure' }).click();
await page.locator('#pane-measure input[type=file]').nth(1).setInputFiles(MEASUREMENT);
await page.waitForFunction(
  () => document.querySelector('#status')?.textContent?.includes('points'),
  null,
  { timeout: 15_000 },
);
console.log('import:', await page.locator('#status').textContent());

await page.getByRole('button', { name: 'Auto-fit' }).click();
await page.waitForFunction(
  () => document.querySelector('#status')?.textContent?.includes('Fitted'),
  null,
  { timeout: 30_000 },
);
console.log('fit:', await page.locator('#status').textContent());
await page.waitForTimeout(400);
await shoot('timbre-measure.png');

// The Bands tab is the hero: the fitted curve and its ten editable nodes. Give it
// enough height that all ten band cards are visible instead of clipped.
await page.setViewportSize({ width: 1600, height: 1180 });
await page.getByRole('tab', { name: 'Bands' }).click();
await page.waitForTimeout(400);
await shoot('timbre-bands.png');
await page.setViewportSize({ width: 1600, height: 1000 });

// Save the profile so the library and device key are populated.
await page.getByRole('tab', { name: 'Profile' }).click();
await page.getByRole('button', { name: 'Save', exact: true }).click();
await page.waitForFunction(
  () => document.querySelector('#status')?.textContent?.includes('Saved'),
  null,
  { timeout: 15_000 },
);
await page.waitForTimeout(400);
await shoot('timbre-profile.png');

await browser.close();

if (errors.length > 0) {
  console.error(errors.join('\n'));
  process.exitCode = 1;
}
