<div align="center">

# Timbre

**Measure your headphones. Fit a correction. Hear it live. Export it to the EQ you already use.**

[![Open Timbre](https://img.shields.io/badge/Open_Timbre-timbre--chi.vercel.app-e8b44a?style=for-the-badge&logo=vercel&logoColor=white)](https://timbre-chi.vercel.app/)

[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-6-646cff?logo=vite&logoColor=white)](https://vite.dev/)
![Backend](https://img.shields.io/badge/backend-none-2ea043)
![PWA](https://img.shields.io/badge/PWA-offline--ready-5a0fc8)
![Lighthouse](https://img.shields.io/badge/Lighthouse%20a11y-100-2ea043)
![Browsers](https://img.shields.io/badge/tested-Chromium%20%7C%20Firefox%20%7C%20WebKit-1f6feb)
![License](https://img.shields.io/badge/license-MIT-2ea043)

<img src="docs/screenshots/timbre-bands.png" alt="Timbre showing a 10-band correction curve fitted to a Sennheiser HD 600 measurement, with the editable band list on the right." width="100%">

<sub>Real session: a Sennheiser HD 600 measurement fitted to the Harman target, 3.99 dB RMS → 0.75 dB.</sub>

</div>

---

## 🎯 Why Timbre?

Your headphones are not flat. The correction that makes them sound right is a **curve**, and
building one usually means installing a system-wide equalizer, trusting a black-box preset, or
staying inside one vendor's app.

Timbre is the missing middle. It is a browser workbench that shows you the measurement, the
target, and the correction side by side, lets you edit every band, plays the result live, and
hands the finished curve to the tool that actually processes audio.

- 🎧 **Measurement-first.** Start from a real capture, not a guess.
- 🧮 **Transparent solver.** A deterministic fit you can inspect, tweak, and undo — not a black box.
- 📦 **Format-faithful export.** The graph, the preview, and the exported profile use the same coefficients.
- 🔒 **No install, no account, no upload.** Audio and profiles never leave your device.

> **Timbre is not a system-wide equalizer.** A browser can only process audio it owns. Timbre
> designs, previews, and compiles the curve; applying it system-wide is the handoff.

## 🧭 How it works

Three ideas explain the whole app:

1. **A curve is a stack of bands.** Each band is a filter with a frequency, a gain, and a Q.
2. **The target defines "right."** The gap between your measurement and the target is the correction.
3. **One set of coefficients runs everything.** The graph, the live preview, and the export share one implementation.

### The loop

```mermaid
flowchart LR
    M["🎧 Headphone measurement<br/>CSV: frequency, dB"] --> R{"Residual<br/>measured + EQ - target"}
    T["🎯 Target curve<br/>Harman, flat, or custom"] --> R
    R --> S["🧮 Auto-fit solver<br/>4-10 peaking bands"]
    S --> C["🎛️ Editable curve<br/>frequency · gain · Q · routing"]
    C --> P["🔊 Live preview<br/>AudioWorklet + limiter"]
    P -.->|tweak a band| C
    C --> E["📦 Export<br/>ParametricEQ.txt · JSON<br/>share link · PNG"]
    %% Invisible spacer: keeps GitHub's viewer controls off the rightmost node.
    P ~~~ PAD["...................."]
    classDef ghost fill:transparent,stroke:transparent,color:transparent;
    class PAD ghost;
```

Import a measurement, pick a target, and the solver proposes a correction. Nothing is locked:
drag a node, change a Q, add a shelf, then listen again. When it sounds right, export it.

### Inside the tab

Everything below the top line runs inside one browser tab. There is no server in this diagram,
because there is no server.

```mermaid
flowchart TB
    IN["Audio file · pink noise · sweep"]
    subgraph TAB["Browser tab — audio and profiles stay on your device"]
        direction LR
        DSP["DSP core<br/>biquads · preamp · solver"]
        WORKLET["AudioWorklet<br/>cascade + limiter"]
        UI["UI layer<br/>graph · bands · panels"]
        STATE["State<br/>bands · preamp · target"]
        DB[("IndexedDB<br/>profiles")]
        FILES["Export<br/>txt · JSON · link · PNG"]
        DSP -->|response curve| UI
        DSP -->|coefficients| WORKLET
        UI <--> STATE
        STATE <--> DB
        STATE --> FILES
    end
    IN --> WORKLET
    WORKLET --> OUT(["Headphones or speakers"])
    %% Invisible spacer: keeps GitHub's viewer controls off the output node.
    OUT ~~~ PAD["...................."]
    classDef ghost fill:transparent,stroke:transparent,color:transparent;
    class PAD ghost;
```

- **UI layer** — the canvas graph, band cards, and the Measure/Profile panels.
- **State** — bands, preamp, device key, and target: one source of truth the rest reads from.
- **DSP core** — builds biquad coefficients, computes the response, and runs the auto-fit.
- **AudioWorklet** — applies the cascade sample by sample on the audio thread, then the limiter.
- **IndexedDB** — stores profiles locally; nothing is uploaded.
- **Export** — serializes the same state to text, JSON, a URL fragment, or a PNG.

### The audio chain

```mermaid
flowchart TB
    SRC["Source · input<br/>file · pink noise · sweep"]
    SRC --> PRE["Preamp<br/>automatic headroom"]
    PRE --> CASCADE["Worklet cascade<br/>10 biquads per channel"]
    CASCADE --> EQG["EQ gain"]
    SRC -->|bypass path| TRIM["RMS-matched trim"]
    TRIM --> DRYG["Dry gain"]
    EQG --> MIX["Mix"]
    DRYG --> MIX
    MIX --> LIM["Lookahead limiter<br/>-0.3 dBTP, 5 ms"]
    LIM --> METER["Peak meter"]
    METER --> OUT(["Output"])
```

Bypass crossfades the wet and dry paths instead of tearing the chain down, so A/B switching is
click-free. The dry path is trimmed to match the wet level, so you compare tone, not loudness.
The limiter sits after the mix, which means it protects both paths, and the meter reads what
actually reaches the device.

## 🎛️ What you can do

### Measure, fit, and refine

<img src="docs/screenshots/timbre-measure.png" alt="The Measure tab: an HD 600 measurement and Harman target overlaid on the fitted EQ, with auto-fit controls and a before/after residual readout." width="100%">

Load a `freq, dB` capture from Squig.link, REW, or AutoEQ. Normalise it to 1 kHz, 500 Hz, a
200–2 kHz mean, or a custom reference. Choose a built-in target (Harman over-ear 2018, Harman
in-ear 2019, diffuse field), flat, none, or your own CSV, then shape it with tilt, bass, treble,
and ear-gain offsets. Auto-fit places 4–10 peaking bands in under 150 ms, and a live residual
strip shows what is left.

### Design and audition

Ten bands — peak, low/high shelf, low/high pass, notch — with per-band left/right/stereo
routing. Drag nodes on the graph or focus it and use the arrow keys. Play a local file, pink
noise, or a sweep, then A/B against the gain-matched bypass. The preamp offsets your largest
boost automatically, and a true-peak limiter keeps the output under −0.3 dBTP.

### Save, export, and share

<img src="docs/screenshots/timbre-profile.png" alt="The Profile tab: device key, profile library, ParametricEQ.txt and JSON import/export, and the Share section with Copy link and Graph PNG." width="100%">

Profiles carry a device key — model, connection, codec, and ANC state — so a wired curve and a
Bluetooth curve can live side by side. Export `ParametricEQ.txt` for the tool that runs your EQ,
back up the library as lossless JSON, copy a share link that carries the curve in the URL
fragment (about 240 characters), or download the graph as a 2× PNG with an optional transparent
background.

| You want to… | Use | What it keeps |
|---|---|---|
| Apply the curve in Equalizer APO, Peace, or Wavelet | `ParametricEQ.txt` | Enabled bands + preamp |
| Keep everything, including disabled bands and routing | Profile JSON | The whole library, lossless |
| Send the curve to someone | Share link | Curve, device key, target, shaping |
| Put the graph in a review or notes | Graph PNG | The current view at 2× |

## 🚀 Try it

**[Open Timbre →](https://timbre-chi.vercel.app/)**

No install, no sign-up. It runs entirely in the tab. Headphones recommended, since the preview
only processes audio the page owns.

### Run it locally

```bash
npm install
npm run dev      # Vite prints the local URL
npm run build    # typecheck + production build
npm run preview  # serve dist/
```

The production build registers a service worker and keeps working offline after the first load.
Serve it from a real origin (not `file://`) for the service worker and install prompt to be
available.

## 📦 Import and export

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

## 🌐 Browser support

`scripts/cross-browser.mjs` drives the live deployment in Chromium, Firefox, and WebKit. It
checks what unit tests cannot: that the UI renders, canvas keyboard editing works, the service
worker serves the app with the network off, a share link round-trips a curve, the graph
downloads as a PNG, and the `AudioWorklet` cascade and limiter actually render audio.

Latest run against <https://timbre-chi.vercel.app/> (service worker cache `timbre-1i9oucg`):

| Engine | UI + a11y | Keyboard | Share link | Graph PNG | Offline reload | Worklet render |
|---|---|---|---|---|---|---|
| Chromium 158 | pass | pass | pass — 244 chars | pass — 1.2 MB | pass | pass — 6 dB boost, peak −0.39 dBFS |
| Firefox 159 (Gecko) | pass | pass | pass — 245 chars | pass — 209 KB | pass | pass — 6 dB boost, peak −0.39 dBFS |
| WebKit 27.2 (Safari engine) | pass | pass | pass — 245 chars | pass — 144 KB | pass | not reachable in this build |

Playwright's Windows WebKit build ships without Web Audio, so audio cannot be driven there. A
manual Safari-on-macOS pass is still worth doing. When a browser exposes no `AudioContext`,
Timbre boots with playback disabled and says so — curve design and export keep working.

## ♿ Accessibility and offline

- Lighthouse accessibility is **100** on the production build.
- Skip link, labelled landmarks, visible focus, and `prefers-reduced-motion` support.
- The canvas is a labelled `application` with a screen-reader description; the peak meter and
  limiter expose their state as text.
- Focus the graph and use the arrow keys to nudge frequency and gain (`Shift` for fine steps),
  `[`/`]` for Q, and `Delete` to disable a band. Globally, `Space` plays/pauses, `B` bypasses,
  `A` adds a band, `E` exports, `1`–`9` select a band, and `Esc` clears the selection.
- The PWA precaches the shell, icons, and hashed assets. A new deploy installs a fresh cache and
  drops the old one; registration is production-only and never blocks startup.

## 🏗️ Project layout

<details>
<summary><b>Source tree</b></summary>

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

</details>

Coefficients are computed once on the main thread and posted to the worklet, so the graph, the
preview, and the export share one implementation. Each config change crossfades the old cascade
into the new one, which avoids clicks and the instability of interpolating coefficients
directly.

The service worker is generated at build time by a small Vite plugin (`offlineShell` in
`vite.config.ts`). It precaches `index.html`, the manifest and icons, and every hashed asset;
the cache name is derived from that file list, so a deploy installs a fresh cache and deletes
the old one. Navigations are network-first with a cached-shell fallback; assets are
cache-first.

## ⚠️ Known limits

- The auto-fit solver places peaking bands only; shelves are still a manual choice.
- Targets are sampled on a 12-points-per-octave grid, so extremely narrow features are smoothed
  to that resolution (measured error stays under 0.1 dB).
- The limiter adds 5 ms of latency to every path. That is inaudible for EQ preview but worth
  knowing if you route the output into a recording.
- Playwright's Windows WebKit build has no Web Audio, so audio is verified only in Chromium and
  Firefox. Everything else in WebKit is exercised.
- `ParametricEQ.txt` cannot represent disabled bands, per-channel routing, or shelf slopes; use
  JSON when those matter.
- Share links omit the measurement and custom target CSVs to stay under 2 KB, so a recipient
  sees the finished curve without the overlays that produced it.
- Desktop-first. Mobile works, but the layout is tighter.

## 🗺️ Roadmap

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

## 🛠️ Development

### Deploying

The app is a static bundle: `npm run build` writes `dist/`, and that is the whole deployment.
There is no server, database, or environment variable. `vercel.json` pins the build (`npm ci`,
`npm run build`, output `dist`) and sets the cache headers a PWA needs: hashed assets are
immutable for a year, while `sw.js` revalidates on every load so a new deploy is picked up.

Import the repo at [vercel.com/new](https://vercel.com/new) and Vercel reads `vercel.json`; every
push to `main` deploys to production, and pull requests get preview URLs. The Hobby plan covers
personal, non-commercial projects.

### Screenshots and cross-engine checks

The README images come from a real session, not a mock. Install Playwright on demand:

```bash
npm i --no-save playwright
npx playwright install chromium webkit firefox
```

Then run either script against the live deployment:

```bash
# Regenerate docs/screenshots/ from the deployed app
APP_URL=https://timbre-chi.vercel.app/ node scripts/screenshots.mjs

# Drive Chromium, Firefox, and WebKit against the deployed app
TIMBRE_URL=https://timbre-chi.vercel.app/ node scripts/cross-browser.mjs
```

`cross-browser.mjs` reads the local `dist/assets/` for the worklet filename, so run
`npm run build` first. Set `CHROME_CHANNEL=chrome` to use an installed Chrome instead of
Playwright's bundled Chromium. Neither script adds Playwright to the project dependencies.

## 📄 License

MIT — see [`LICENSE`](./LICENSE). The bundled AutoEQ target data and demo measurement keep their
upstream attribution; see Credits.

## 🙏 Credits

Built-in target curves are sampled from [AutoEQ](https://github.com/jaakkopasanen/AutoEq)
(MIT), which also redistributes the [oratory1990](https://www.reddit.com/r/oratory1990/)
measurements used for the demo data in `docs/demo/`. Filter math follows the RBJ audio EQ
cookbook.
