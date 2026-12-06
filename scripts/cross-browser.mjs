/**
 * Cross-browser smoke test for the production build.
 *
 * Loads the built app in Chromium, Firefox, and WebKit and checks the things a
 * unit test cannot: that the UI renders on every engine, that canvas keyboard
 * editing works, that the service worker serves the app with the network off,
 * and that the AudioWorklet cascade + limiter actually render audio.
 *
 * Playwright is not a project dependency. Install it on demand:
 *
 *   npm i --no-save playwright
 *   npx playwright install webkit firefox
 *   npm run build
 *   npm run preview -- --port 4175 --strictPort   # separate terminal
 *   node scripts/cross-browser.mjs
 *
 * Override the target with TIMBRE_URL. Set CHROME_CHANNEL to test the installed
 * Chrome instead of Playwright's bundled Chromium.
 */
import { readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = process.env.TIMBRE_URL ?? 'http://localhost:4175/';
const DIST = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'assets');
const SHOTS = tmpdir();

let playwright;
try {
  playwright = await import('playwright');
} catch {
  console.error(
    'Playwright is not installed. Run:  npm i --no-save playwright && npx playwright install webkit firefox',
  );
  process.exit(1);
}
const { chromium, firefox, webkit } = playwright;

const workletFile = readdirSync(DIST).find(
  (name) => name.startsWith('biquad-processor') && name.endsWith('.js'),
);
if (!workletFile) throw new Error(`No worklet bundle in ${DIST} — run "npm run build" first.`);
const workletUrl = `./assets/${workletFile}`;

function withTimeout(promise, ms, label) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(`${label} timed out`)), ms)),
  ]);
}

async function run(name, launch) {
  const result = { engine: name, checks: {}, consoleErrors: [], pageErrors: [] };
  let browser;
  try {
    browser = await launch();
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    // Capture clipboard writes so the share-link flow is testable in engines
    // that do not grant clipboard-read permission to automation.
    await context.addInitScript(() => {
      window.__timbreCopied = [];
      try {
        Object.defineProperty(navigator, 'clipboard', {
          configurable: true,
          value: {
            writeText: async (text) => {
              window.__timbreCopied.push(String(text));
            },
          },
        });
      } catch {
        // Some engines expose a non-configurable clipboard; the suite reports
        // the share check as skipped instead.
      }
    });
    const page = await context.newPage();
    page.on('console', (msg) => {
      if (msg.type() === 'error') result.consoleErrors.push(msg.text());
    });
    page.on('pageerror', (error) => result.pageErrors.push(String(error)));

    await page.goto(BASE, { waitUntil: 'load', timeout: 30000 });

    result.checks.dom = await page.evaluate(() => {
      const canvas = document.querySelector('#eq');
      const skip = document.querySelector('.skip-link');
      let reducedMotion = false;
      let rules = 0;
      for (const sheet of document.styleSheets) {
        try {
          rules += sheet.cssRules.length;
          for (const rule of sheet.cssRules) {
            if (rule.conditionText?.includes('prefers-reduced-motion')) reducedMotion = true;
          }
        } catch {
          // Cross-origin sheets are not readable; ours are same-origin.
        }
      }
      return {
        title: document.title,
        bands: document.querySelectorAll('.band').length,
        canvasRole: canvas?.getAttribute('role'),
        canvasDescribedBy: canvas?.getAttribute('aria-describedby'),
        skipFirst: document.body.firstElementChild === skip,
        limiter: document.querySelector('#limiter-ind')?.title ?? null,
        cssRules: rules,
        reducedMotion,
        prod: !('__timbre' in window),
        webAudio: typeof AudioContext === 'function',
      };
    });

    // Canvas keyboard editing: focus the graph and nudge the selected band.
    await page.locator('#eq').focus();
    const before = await page.locator('.band .gain').evaluateAll((els) => els.map((el) => el.value));
    await page.keyboard.press('ArrowUp');
    const after = await page.locator('.band .gain').evaluateAll((els) => els.map((el) => el.value));
    result.checks.keyboard = {
      focused: await page.evaluate(() => document.activeElement?.id),
      changed: before.some((value, index) => value !== after[index]),
    };

    // Preview: clicking a transport button is a user gesture, so autoplay is allowed.
    const pink = page.getByRole('button', { name: 'Pink noise' });
    if (await pink.isEnabled()) {
      await pink.click();
      await page.waitForTimeout(700);
      result.checks.preview = await page.evaluate(() => document.querySelector('#status')?.textContent);
    } else {
      result.checks.preview = await page.evaluate(() => {
        const button = document.querySelector('#btn-play');
        return button?.disabled
          ? `disabled: ${button.title}`
          : document.querySelector('#status')?.textContent;
      });
    }

    // A real offline render through the cascade and limiter.
    result.checks.worklet = await page.evaluate(async ({ url }) => {
      try {
        const fs = 48000;
        const ctx = new OfflineAudioContext(2, fs / 2, fs);
        await ctx.audioWorklet.addModule(url);

        const buffer = ctx.createBuffer(2, fs / 2, fs);
        for (let channel = 0; channel < 2; channel++) {
          const data = buffer.getChannelData(channel);
          for (let i = 0; i < data.length; i++) {
            data[i] = 0.5 * Math.sin((2 * Math.PI * 1000 * i) / fs);
          }
        }

        // +6 dB peaking at 1 kHz, Q 1 (RBJ), computed here so the test is standalone.
        const A = Math.pow(10, 6 / 40);
        const w0 = (2 * Math.PI * 1000) / fs;
        const alpha = Math.sin(w0) / 2;
        const a0 = 1 + alpha / A;
        const band = {
          b0: (1 + alpha * A) / a0,
          b1: (-2 * Math.cos(w0)) / a0,
          b2: (1 - alpha * A) / a0,
          a1: (-2 * Math.cos(w0)) / a0,
          a2: (1 - alpha / A) / a0,
          channel: 0,
        };

        const source = ctx.createBufferSource();
        source.buffer = buffer;

        const cascade = new AudioWorkletNode(ctx, 'timbre-biquad', {
          numberOfInputs: 1,
          numberOfOutputs: 1,
          outputChannelCount: [2],
          channelCount: 2,
          channelCountMode: 'explicit',
        });
        const limiter = new AudioWorkletNode(ctx, 'timbre-limiter', {
          numberOfInputs: 1,
          numberOfOutputs: 1,
          outputChannelCount: [2],
          channelCount: 2,
          channelCountMode: 'explicit',
        });
        cascade.port.postMessage({ type: 'config', bands: [band], rampMs: 0 });
        limiter.port.postMessage({
          type: 'limiter-config',
          ceilingDb: -0.3,
          lookaheadMs: 5,
          releaseMs: 80,
        });

        source.connect(cascade);
        cascade.connect(limiter);
        limiter.connect(ctx.destination);

        // Let the config message reach the processor before rendering starts;
        // otherwise the first render can run with an empty (passthrough) chain.
        await new Promise((done) => setTimeout(done, 50));
        source.start();

        const out = await ctx.startRendering();
        const data = out.getChannelData(0);
        let peak = 0;
        let energy = 0;
        const from = Math.floor(fs * 0.3);
        for (let i = from; i < data.length; i++) {
          peak = Math.max(peak, Math.abs(data[i]));
          energy += data[i] * data[i];
        }
        const rms = Math.sqrt(energy / (data.length - from));
        return {
          ok: true,
          finite: data.every((sample) => Number.isFinite(sample)),
          peakDb: Number((20 * Math.log10(Math.max(peak, 1e-9))).toFixed(2)),
          rmsDb: Number((20 * Math.log10(Math.max(rms, 1e-9))).toFixed(2)),
          withinCeiling: peak <= 0.9672, // −0.3 dBFS
          boosted: rms > 0.35,
        };
      } catch (error) {
        return { ok: false, error: String(error) };
      }
    }, { url: workletUrl });

    // Service worker: install, then reload so it controls the page.
    result.checks.serviceWorker = await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) return { unsupported: true };
      try {
        const registration = await Promise.race([
          navigator.serviceWorker.ready,
          new Promise((_, reject) => setTimeout(() => reject(new Error('ready timeout')), 12000)),
        ]);
        await new Promise((done) => setTimeout(done, 800));
        const keys = await caches.keys();
        let entries = 0;
        for (const key of keys) entries += (await (await caches.open(key)).keys()).length;
        return { scope: registration.scope, keys, entries };
      } catch (error) {
        return { error: String(error) };
      }
    });

    await page.reload({ waitUntil: 'load', timeout: 30000 });
    result.checks.controlled = await page.evaluate(() => ({
      controller: navigator.serviceWorker.controller?.scriptURL ?? null,
      bands: document.querySelectorAll('.band').length,
    }));

    result.screenshot = join(SHOTS, `timbre-${name}.png`);
    await page.screenshot({ path: result.screenshot });

    // Share link: copy through the UI, then open it and check the curve arrives.
    await page.getByRole('tab', { name: 'Profile' }).click();
    await page.getByLabel('Profile name').fill('Cross-engine share');
    await page.getByLabel('Headphone model').fill('Test HP');
    await page.getByRole('button', { name: 'Copy link' }).click();
    const shareUrl = await page
      .waitForFunction(() => window.__timbreCopied?.[0] ?? null, null, { timeout: 15000 })
      .then((handle) => handle.jsonValue())
      .catch(() => null);

    if (shareUrl) {
      await page.goto(shareUrl, { waitUntil: 'load', timeout: 30000 });
      await page
        .waitForFunction(() => document.querySelector('#status')?.textContent?.includes('Opened shared curve'), null, {
          timeout: 15000,
        })
        .catch(() => {});
      result.checks.share = await page.evaluate((url) => {
        const hash = new URL(url).hash;
        const inputs = [...document.querySelectorAll('.profile-section input')];
        return {
          urlLength: url.length,
          hashLength: hash.length,
          mode: hash.match(/^#p=(.)/)?.[1] ?? null,
          name: inputs[0]?.value ?? null,
          model: inputs[1]?.value ?? null,
          bands: document.querySelectorAll('.band').length,
          dirty: document.querySelector('.dirty-dot')?.hidden === false,
          status: document.querySelector('#status')?.textContent ?? null,
        };
      }, shareUrl);
    } else {
      result.checks.share = { skipped: 'clipboard stub did not receive a URL' };
    }

    // Graph image export through the real UI; capture the download instead of
    // writing into the user's Downloads folder.
    await page.getByRole('tab', { name: 'Profile' }).click();
    try {
      const [download] = await Promise.all([
        page.waitForEvent('download', { timeout: 15000 }),
        page.getByRole('button', { name: 'Graph PNG' }).click(),
      ]);
      const failure = await download.failure();
      const filePath = await download.path().catch(() => null);
      result.checks.image = {
        name: download.suggestedFilename(),
        failure,
        bytes: filePath ? statSync(filePath).size : null,
      };
    } catch (error) {
      result.checks.image = { error: String(error) };
    }

    // Offline reload with the server unreachable.
    await context.setOffline(true);
    let reloadError = null;
    try {
      await page.reload({ waitUntil: 'load', timeout: 20000 });
    } catch (error) {
      reloadError = String(error);
    }
    result.checks.offline = await page
      .evaluate(() => ({
        title: document.title,
        bands: document.querySelectorAll('.band').length,
        canvas: !!document.querySelector('#eq'),
        cssRules: [...document.styleSheets].reduce((total, sheet) => {
          try {
            return total + sheet.cssRules.length;
          } catch {
            return total;
          }
        }, 0),
      }))
      .catch((error) => ({ error: String(error) }));
    if (reloadError) result.checks.offline.reloadError = reloadError;
    await context.setOffline(false);

    await context.close();
  } catch (error) {
    result.fatal = String(error);
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
  return result;
}

const engines = [
  ['webkit', () => webkit.launch()],
  ['firefox', () => firefox.launch()],
  [
    'chromium',
    () => chromium.launch(process.env.CHROME_CHANNEL ? { channel: process.env.CHROME_CHANNEL } : {}),
  ],
];

const report = [];
for (const [name, launch] of engines) {
  const result = await withTimeout(run(name, launch), 180000, name);
  report.push(result);
}

console.log(
  JSON.stringify(
    report.map((result) => ({
      engine: result.engine,
      bands: result.checks.dom?.bands,
      keyboard: result.checks.keyboard?.changed,
      preview: result.checks.preview,
      worklet: result.checks.worklet,
      serviceWorker: result.checks.serviceWorker?.keys,
      controlled: !!result.checks.controlled?.controller,
      share: result.checks.share,
      image: result.checks.image,
      offline: result.checks.offline,
      consoleErrors: result.consoleErrors,
      pageErrors: result.pageErrors,
      fatal: result.fatal,
    })),
    null,
    2,
  ),
);
