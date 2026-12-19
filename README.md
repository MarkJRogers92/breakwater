# BREAKWATER — Harbor Freight Circuit

A dusk harbor racing game built with Three.js r187, TypeScript and Vite, rendered through the native WebGPU backend.

**Play online:** https://markjrogers92.github.io/breakwater/

Requires a desktop browser with native WebGPU support (Chrome or Chromium recommended). The game rejects unsupported backends instead of falling back to software rendering.

## Controls

| Input | Action |
|---|---|
| W / ↑ | Throttle |
| S / ↓ | Brake (reverses once nearly stopped) |
| A / ←, D / → | Steer |
| Space | Handbrake |
| R | Reset to last checkpoint |
| Esc | Pause / resume |

Drive the dock straight, drift through the Slingshot bend while charging the boost, straighten out to release it, and complete one lap of the Harbor course against three rivals.

## Local development

```bash
npm ci
npm run dev -- --host 127.0.0.1 --port 5173
```

Open http://127.0.0.1:5173/.

Production build and preview:

```bash
npm run build
npm run preview
```

## Verification

```bash
node tests/harbor-car-geometry.mjs
npm run typecheck
npm test
node tests/harbor-smoke.mjs
node tests/harbor-evidence.mjs evidence/<round>
```

- `tests/harbor-car-geometry.mjs`: procedural car geometry invariants.
- `tests/sim-core.test.ts`: deterministic simulation, physics and AI race tests.
- `tests/harbor-smoke.mjs`: native WebGPU smoke and real keyboard input in installed Chrome.
- `tests/harbor-evidence.mjs`: matched 1080p captures and hero crop; add `--wheels` for the low side views and `--front` for the verification-only three-quarter front view.

## Project layout

- `src/sim/`: deterministic fixed-step simulation, Harbor course and race logic.
- `src/view/`: procedural WebGPU/TSL scene, cars, track, textures and atmosphere.
- `src/main.ts`, `index.html`, `src/style.css`: app boot, HUD, controls, overlays.
- `tests/`: simulation, geometry, browser smoke and evidence harnesses.
- `evidence/`: per-round screenshots, hashes and visual-review notes (including intermediate and diagnostic captures).
- `PROGRESS.md`: round-by-round engineering and review history.

All game assets are procedural; there are no external image, audio or model dependencies.

## Deployment

Pushes to `main` run `.github/workflows/pages.yml`, which runs `npm ci`, typecheck, the simulation tests and the Vite build, then deploys `dist/` to GitHub Pages. `vite.config.ts` sets a relative base so built assets resolve under the `/breakwater/` path.
