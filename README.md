<div align="center">

# Timbre

**Design a headphone correction curve in your browser, hear it live, and export a profile the EQ you already run can load. Measurement in, `ParametricEQ.txt` out — no install, no account, no upload.**

[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-6-646cff?logo=vite&logoColor=white)](https://vite.dev/)
![Backend](https://img.shields.io/badge/backend-none-2ea043)
![PWA](https://img.shields.io/badge/PWA-offline--ready-5a0fc8)
![Lighthouse](https://img.shields.io/badge/Lighthouse%20a11y-100-2ea043)
![Browsers](https://img.shields.io/badge/tested-Chromium%20%7C%20Firefox%20%7C%20WebKit-1f6feb)

[Why](#why-timbre) · [Features](#what-it-does) · [Quick start](#quick-start) · [Formats](#import-and-export) · [How it works](#how-it-works)

<img src="docs/screenshots/timbre-bands.png" alt="Timbre showing a 10-band correction curve fitted to a Sennheiser HD 600 measurement, with the editable band list on the right." width="100%">

</div>

---

## Why Timbre?

Headphones are not flat, and the correction that makes one sound right is a curve, not a
preset. AutoEQ publishes thousands of them, but actually using one usually means installing a
system-wide equalizer, trusting a black-box preset, or staying inside one vendor's app.

Timbre is the missing middle: a measurement-first workbench that runs entirely in a browser
tab. It shows you the measurement, the target, and the correction side by side, lets you edit
every band, and hands the finished curve to the tool that actually processes audio.

- **Measurement-first.** Import a `freq, dB` capture from Squig.link, REW, or AutoEQ, overlay
  a target, and fit a correction in one click — then keep editing the result like any other
  curve.
- **Transparent solver.** The auto-fit is deterministic coordinate descent, not a neural net.
  You set the band count, gain and Q limits, and the fit window; every band it produces is a
  normal, editable peaking filter.
- **Format-faithful export.** The same coefficients feed the graph, the live preview, and the
  exported `ParametricEQ.txt`, so what you hear is what Equalizer APO, Peace, or Wavelet will
  load. Shelves export RBJ slope as the Q those tools expect.
- **Zero install, zero upload.** Profiles live in IndexedDB. Audio is processed in an
  `AudioWorklet` on your machine. There are no accounts, no telemetry, and no server.

> **Timbre is not a system-wide equalizer.** A browser can only process audio it owns. Timbre
> is a *design and preview* tool plus a *profile compiler*; the handoff is the product.

## What it does

### Design and audition

Ten parametric bands (peak, low/high shelf, low/high pass, notch), per-band left/right/stereo
routing, and a drag-to-edit response graph. Play a local file, pink noise, or a sweep, then A/B
against a gain-matched bypass. Automatic preamp offsets your largest boost; a lookahead limiter
holds the master at −0.3 dBTP so inter-sample peaks cannot clip.

### Measure, target, and fit

<img src="docs/screenshots/timbre-measure.png" alt="The Measure tab: an HD 600 measurement and Harman target overlaid on the fitted EQ, with auto-fit controls and a before/after residual readout." width="100%">

Import a measurement and normalise it to 1 kHz, 500 Hz, a 200–2 kHz mean, or a custom
reference. Choose a built-in target (Harman over-ear 2018, Harman in-ear 2019, diffuse field),
flat, none, or your own CSV, then shape it with tilt, bass, treble, and ear-gain offsets.
Auto-fit places 4–10 peaking bands in under 150 ms; on the bundled HD 600 data it takes a
3.99 dB RMS residual down to 0.75 dB. A live residual strip shows what is left.

### Save, export, and share

<img src="docs/screenshots/timbre-profile.png" alt="The Profile tab: device key, profile library, ParametricEQ.txt and JSON import/export, and the Share section with Copy link and Graph PNG." width="100%">

Every profile carries a device key — model, connection, codec, and ANC state — so you can keep
a wired and a Bluetooth curve side by side and get a non-blocking warning when they do not
match. Export `ParametricEQ.txt` for the tool that runs your EQ, or back up the whole library as
lossless JSON. Copy a share link that carries the curve in the URL fragment (about 240
characters for 10 bands), or download the response graph as a 2× PNG with an optional
transparent background.

## Quick start

```bash
npm install
npm run dev
```

Then open <http://localhost:5173>.

```bash
npm run build      # typecheck + production build
npm run preview    # serve dist/ and exercise the service worker
npm run typecheck  # types only
```

The production build registers a service worker on first load, so it keeps working after a
reload with the network off. Serve it from a real origin (not `file://`) for the service worker
and install prompt to be available.

## Import and export

| Direction | Format | What travels |
|---|---|---|
| Import | `ParametricEQ.txt` | AutoEQ, Equalizer APO, Peace, and Wavelet profiles: enabled bands + preamp |
| Import | Profile JSON | The whole library, lossless — disabled bands, routing, shelf slopes, measurement, target |
| Import | Measurement CSV | `freq, dB` from Squig.link, REW, AutoEQ — comma, semicolon, tab, or whitespace |
| Import | Target CSV | `freq, dB` custom target, same flexible parsing |
| Export | `ParametricEQ.txt` | Enabled bands and an explicit `Preamp:` line |
| Export | Profile JSON | Whole-library backup and restore |
| Export | Share link | Curve, device key, preamp, built-in target, and target shaping in the URL fragment |
| Export | Graph PNG | The current graph at 2×, with or without the background |

`ParametricEQ.txt` carries enabled bands only. JSON is the lossless format for disabled bands,
per-channel routing, shelf slopes, and the measurement/target context. Share links stay under
2 KB by omitting the measurement and any custom target CSV.

## Browser support

`scripts/cross-browser.mjs` drives the production build in Chromium, Firefox, and WebKit and
checks what unit tests cannot: that the UI renders, canvas keyboard editing works, the service
worker serves the app with the network off, a share link round-trips a curve, the graph
downloads as a PNG, and the `AudioWorklet` cascade and limiter actually render audio.

| Engine | UI + a11y | Keyboard | Share link | Graph PNG | Offline reload | Worklet render |
|---|---|---|---|---|---|---|
| Chromium 158 | pass | pass | pass — 236 chars | pass — 1.2 MB | pass | pass — 6 dB boost, peak −0.39 dBFS |
| Firefox 159 (Gecko) | pass | pass | pass — 237 chars | pass — 209 KB | pass | pass — 6 dB boost, peak −0.39 dBFS |
| WebKit 27.2 (Safari engine) | pass | pass | pass — 237 chars | pass — 144 KB | pass | not reachable in this build |

Playwright's Windows WebKit build ships without Web Audio, so audio cannot be driven there. A
manual Safari-on-macOS pass is still worth doing. When a browser exposes no `AudioContext`,
Timbre boots with playback disabled and says so, rather than failing to render — curve design
and export keep working.

## Accessibility and offline

- Lighthouse accessibility is **100** on the production build.
- Skip link, labelled landmarks, visible focus, and `prefers-reduced-motion` support.
- The canvas is a labelled `application` with a screen-reader description; the peak meter
  exposes its value as text.
- Focus the graph and use the arrow keys to nudge frequency and gain (`Shift` for fine steps),
  `[`/`]` for Q, and `Delete` to disable a band. Globally, `Space` plays/pauses, `B` bypasses,
  `A` adds a band, `E` exports, `1`–`9` select a band, and `Esc` clears the selection.
- Installing the PWA precaches the shell, icons, and hashed assets. A new deploy installs a
  fresh cache and deletes the old one; registration is production-only and never blocks
  startup.

## How it works

```
index.html
public/
  manifest.webmanifest   PWA metadata
  icon-*.png, icon.svg   install icons
src/
  main.ts                wiring, transport, state, keyboard shortcuts
  pwa.ts                 production-only service-worker registration
  style.css
  audio/
    dsp.ts               RBJ biquads, magnitude response, auto-preamp
    engine.ts            Web Audio graph, sources, limiter, gain matching
    fit.ts               deterministic multi-band auto-fit solver
    worklet/
      biquad-processor.ts   AudioWorklet cascade + true-peak limiter
  formats/
    parametric.ts        ParametricEQ.txt parse + export
    profileJson.ts       lossless profile JSON
    shareLink.ts         compressed URL-fragment profile links
  storage/
    profiles.ts          IndexedDB profile store
  model/
    band.ts              Band model, defaults, formatting helpers
    measurement.ts       measurement CSV parsing, normalisation, smoothing
    target.ts            target selection, shape adjustments, custom targets
    targets.ts           bundled AutoEQ target data (121-point grid)
    profile.ts           Profile + device key model, validation
  ui/
    graph.ts             canvas response plot, overlays, pointer interaction
    bandList.ts          per-band controls
    measurePanel.ts      measurement, target, and auto-fit UI
    profilePanel.ts      profile library and import/export UI
```

Signal flow:

```
input ──► preamp ──► worklet cascade (10 biquads, L/R) ──► eqGain ──┐
  └──────────────────────────────────────────► dryTrim ──► dryGain ──┴──► outGain
                                                                           │
                    destination ◄── masterAnalyser ◄── lookahead limiter ◄─┘
```

Bypass crossfades `eqGain` against `dryGain` rather than tearing the chain down, so A/B
switching is click-free. `dryTrim` follows the RMS ratio of the two paths, which keeps the
comparison honest while audio plays. The limiter sits after the mix, so it protects both the EQ
and bypass paths, and the peak meter reads what actually reaches the device.

Coefficients are computed once on the main thread and posted to the worklet, so the graph, the
preview, and the export share one implementation. Each config change crossfades the old cascade
into the new one, which avoids clicks and the instability of interpolating coefficients
directly.

The service worker is generated at build time by a small Vite plugin (`offlineShell` in
`vite.config.ts`). It precaches `index.html`, the manifest and icons, and every hashed asset;
the cache name is derived from that file list, so a deploy installs a fresh cache and deletes
the old one. Navigations are network-first with a cached-shell fallback; assets are
cache-first.

## Known gaps

- The auto-fit solver places peaking bands only; shelves are still a manual choice.
- Targets are sampled on a 12-points-per-octave grid, so extremely narrow features are
  smoothed to that resolution (measured error stays under 0.1 dB).
- The limiter adds 5 ms of latency to every path. That is inaudible for EQ preview but worth
  knowing if you route the output into a recording.
- Playwright's Windows WebKit build has no Web Audio, so audio is verified only in Chromium and
  Firefox. Everything else in WebKit is exercised.
- `ParametricEQ.txt` cannot represent disabled bands, per-channel routing, or shelf slopes;
  use JSON when those matter.
- Share links omit the measurement and custom target CSVs to stay under 2 KB, so a recipient
  sees the finished curve without the overlays that produced it.
- Desktop-first. Mobile works, but the layout is tighter.

## Roadmap

| Milestone | Scope |
|---|---|
| M0 | Playback, preamp, 5 bands, graph ✅ |
| M1 | AudioWorklet cascade, 10 bands, all filter types, per-channel, undo, gain-matched A/B ✅ |
| M2 | Profiles, `ParametricEQ.txt` import/export, JSON, device keys ✅ |
| M3 | Measurement CSV overlay, target curves, auto-fit solver ✅ |
| M4 | Lookahead limiter, PWA/offline, accessibility pass ✅ |
| M5 | URL-fragment share links, graph PNG export ✅ |
| Next | Tab capture, a static community profile index |

See [`PRD.md`](./PRD.md) for the full requirements.

## Development

The README screenshots are generated from a real session, not mocked. With the dev server
running:

```bash
npm i --no-save playwright
npx playwright install chromium
node scripts/screenshots.mjs   # writes docs/screenshots/
```

`node scripts/cross-browser.mjs` runs the cross-engine suite against `dist/`; see
[Browser support](#browser-support) for the setup. Neither script adds Playwright to the
project dependencies.

### Deploying

The app is a static bundle: `npm run build` writes `dist/`, and that is the whole deployment.
There is no server, database, or environment variable, and the build uses a relative base
(`base: './'`) with scope-relative service-worker URLs, so it runs at a domain root or under a
subpath without changes.

`vercel.json` pins the build (`npm ci`, `npm run build`, output `dist`) and sets the cache
headers that matter for a PWA: hashed assets are immutable for a year, while `sw.js`
revalidates on every load so a new deploy is picked up.

**From the dashboard (recommended).** Import this repo at
[vercel.com/new](https://vercel.com/new). Vercel reads `vercel.json`, so the defaults are
already correct — no environment variables are needed. Every push to `main` then deploys to
production, and pull requests get preview URLs.

**From the CLI.** `npx vercel` links the project and uploads a preview; `npx vercel --prod`
promotes it.

HTTPS is required for the service worker and the install prompt, and Vercel provides it.
Because audio and profiles stay in the browser, the host only ever serves files. The Hobby plan
covers personal, non-commercial projects; commercial use needs Pro.

## Credits

Built-in target curves are sampled from [AutoEQ](https://github.com/jaakkopasanen/AutoEq)
(MIT), which also redistributes the [oratory1990](https://www.reddit.com/r/oratory1990/)
measurements used for the demo data in `docs/demo/`. Filter math follows the RBJ audio EQ
cookbook.
