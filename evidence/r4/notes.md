# R4 — hero rear-glass dusk reflection + integrated tail panel

## Why
R3 grid reviewers (Claude, GPT) agreed the rear glass still read as flat black and that the dark
taillight surround looked like a heavy toy graphic. This pass isolates those two cues only.

## Scope changed
- `src/view/textures.ts`: new `makeGlassReflectionTexture()` — 128×128 procedural dusk map
  (dark zenith, warm horizon band at ~62–72 % height, faint gantry beam/posts, diagonal sheen).
- `src/view/cars.ts`:
  - hoisted rear-glass constants and `rearGlassPoint()`; added exported
    `heroRearGlassReflectionGeometry()` — the same 10×5 bowed grid with uv, lifted 4 mm along the
    glass outward normal (0, 0.632, −0.775); `heroCabinGeometry()` reuses the helper (unchanged shape).
  - `heroGlassReflection` `MeshBasicNodeMaterial` (additive, transparent, `depthWrite: false`,
    opacity 0.55, `toneMapped`) on a hero-only overlay mesh (`renderOrder = 2`).
  - Hero rear fascia panel and slimmed tail-lamp housings are now `bodyMat`/charcoal gasket
    (housing scaled 0.93 × 0.62 × 0.85, pulled 8 mm forward); lamp lenses and centre bar unchanged.
  - Rivals' geometry, glass, paint and trim (`withBeam === false`) untouched.
- `tests/harbor-car-geometry.mjs`: new assertions — uv present on every overlay vertex, vertical
  gradient span > 0.95, every overlay vertex 1.5–6 mm outside its matching rear-glass vertex.

## Test-first
- `node tests/harbor-car-geometry.mjs` before implementation → exit 1,
  `SyntaxError: ... does not provide an export named 'heroRearGlassReflectionGeometry'` (RED).
- After implementation → exit 0:
  `CAR GEOMETRY PASS — hero hull 354 verts / 704 tris, crown 0.049m, tail half-width 0.769m; hero cabin 140 verts, rear crown 0.058m, bow 0.043m; reflection overlay 66 verts`.

## Checks (all run after final edit)
- `npm test` → 18 pass, 0 fail, exit 0.
- `npm run typecheck` → exit 0.
- explicit strict `tsc --noEmit --strict ... src/main.ts src/view/{cars,textures,track,world}.ts` → exit 0 (`RENDERER_TSC_OK`).
- `node tests/harbor-smoke.mjs` → `HARBOR SMOKE PASS`, exit 0 (native `webgpu / WebGPUBackend`,
  real ArrowUp 5.9 m/s / 3.3 m, ArrowRight steer −1.00 dyaw −0.304, Esc pause/resume, R reset,
  WASD, Space 6.3→3.1 m/s, blur auto-pause, no page/console errors).
- `node tests/harbor-evidence.mjs evidence/r4` → `HARBOR EVIDENCE PASS`, exit 0:
  - `evidence/r4/harbor-grid-1920x1080.png` grid s=773.9 0.0 m/s, 1920×1080, sha256 `4b4713ff66c7860a81e5fa4936d1be8b7a441902f73c9b15734e6d1a39b7310c`
  - `evidence/r4/harbor-underway-1920x1080.png` racing s=30.2 17.4 m/s
  - `evidence/r4/harbor-bend-1920x1080.png` racing s=166.5 21.6 m/s
- R3 baseline unchanged: `evidence/r3/harbor-grid-1920x1080.png` sha256 `82c06f00…` (1920×1080).

## Visible result (R3 → R4 grid, same camera)
- Rear glass now carries a dusk gradient: warm horizon band across the middle-lower glass with a
  darker blue-grey upper band and a faint beam silhouette, instead of a flat near-black pane.
- Tail lamps now sit in a red painted tail panel with slim dark gaskets behind each lens; the wide
  black surround is gone and the lenses stay legible.
- Still stylized: wing, roof, pillars, wheel arches and the low-detail harbor remain simple forms.
  Photorealism not claimed. Independent review: see `PROGRESS.md` R4 receipt.
