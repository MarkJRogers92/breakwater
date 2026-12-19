# R3 — hero car body crown / rear glass / paint polish

## Baseline
- Opened `evidence/r2/harbor-grid-1920x1080.png` (1920×1080, sha `61bd43b1…`): from the grid chase camera the hero's rear glass read as a flat near-black plane, the trunk/quarter shoulders read as a flat slab cross-section with a hard rear-panel crease, and the red paint showed flat, hard toy-like specular patches.
- Pre-change probes: `hullGeometry()` bbox x ±0.850, y 0.225..1.070, z −2.207..2.240; `cabinGeometry()` bbox x ±0.770, y 0.945..1.460, z −1.260..0.600.

## Scope changed
- `src/view/cars.ts` only app file:
  - `heroHullGeometry()` — hero-only 22-station × 16-point lofted hull (354 verts / 704 tris) with smooth indexed normals, mirrored/crowned cross-sections, rounded shoulders and tapered fender-to-tail plan, plus rounded end caps. Preserves wheel stations, side skirts/arches, tail-lamp/fascia/wing envelope and tight overall footprint.
  - `heroCabinGeometry()` — hero-only greenhouse (140 verts): rear glass and windscreen are 10×5 curved grids; rear glass bottom follows the trunk crown (+0.058 m centre), top follows roof crown and the glass bows 0.043 m off a planar chord for a real reflection roll; windscreen matches hood crown; side windows stay flush with pillars.
  - `heroGlass` material (tinted dusk blue `0x1c2d3b`, opaque, clearcoat 1 / roughness 0.10 / envMapIntensity 1.65 — no transparency or emissive fill).
  - Hero paint branch on existing `withBeam` flag: roughness 0.36, metalness ×0.88, clearcoat 0.78, clearcoatRoughness 0.22, envMapIntensity 1.08 (broader highlight roll-off over the new contours). Rivals keep old hull/cabin/glass and exact old paint values (`withBeam === false` path unchanged).
  - Kept roof, pillars, wing, fascia, grille, mirrors, tail housings/lenses, splitter/diffuser/skirts, wheels/arches and headlight pool untouched.
- Added `tests/harbor-car-geometry.mjs` (assert-based geometry check; not wired into `npm test`); no other project/config/evidence files changed. `evidence/{before,after,r2}` untouched.

## Test-first / geometry regression
- RED before implementation: `node tests/harbor-car-geometry.mjs` → `SyntaxError: ... does not provide an export named 'heroCabinGeometry'`, exit 1.
- GREEN after implementation: `node tests/harbor-car-geometry.mjs` → **CAR GEOMETRY PASS — hero hull 354 verts / 704 tris, crown 0.049m, tail half-width 0.769m; hero cabin 140 verts, rear crown 0.058m, bow 0.043m** (exit 0). Asserts finite positions/unit normals, hull symmetry, loft density/triangulation, crowned trunk band, tail width fits fascia/lamps (0.769 m half-width vs 0.745 m fascia half-width) with >0.04 m rounding vs mid-body, tight bounds, cabin bounds fit roof/pillars, rear glass tessellation, crown-following bottom edge and non-planar bow.

## Screenshot evidence (`node tests/harbor-evidence.mjs evidence/r3`)
Existing script output-dir arg; production build + installed Chrome native WebGPU; real keyboard input only. Captured 2026-12-16 UTC.

| Path | Dimensions | Capture state | Stats mean/std/colors | mtime UTC | SHA-256 |
| --- | --- | --- | --- | --- | --- |
| `evidence/r3/harbor-grid-1920x1080.png` | 1920×1080 | grid, s=773.9, 0.0 m/s | 59.5 / 53.8 / 625 | 21:47:45 | `82c06f00bb4bb8f776678380e8a38a879dd96db32bd3712cece804c33a6e2aa8` |
| `evidence/r3/harbor-underway-1920x1080.png` | 1920×1080 | racing, s=31.1, 14.2 m/s | 64.7 / 53.1 / 587 | 21:47:54 | `0cc3c122270f660b2fc706dfa31876977db8c3ff45f2227f5cc63b3c24c92ce4` |
| `evidence/r3/harbor-bend-1920x1080.png` | 1920×1080 | racing, s=166.4, 22.6 m/s | 69.7 / 55.1 / 457 | 21:48:02 | `d31af749be1afd90f520ed2fd79c7c0b548e8eb3f7015db81899a87d55af619f` |

- Opened R3 grid alongside R2 grid (both verified 1920×1080 by `sips`). Stationary camera pose matches: both grid captures are phase `grid`, s=773.9, 0.0 m/s, HUD `0:00.000`; `main.ts`/camera untouched. Moving captures are timing-dependent (underway speed/s differs; bend close at s=166.4/22.6 m/s) and are not used for pose-matched A/B.
- R2 baseline hash re-checked unchanged: `evidence/r2/harbor-grid-1920x1080.png` = `61bd43b1…`; R2 underway `bc683551…`, bend `dd583c86…` unchanged.

## Narrow before/after assessment (R2 grid → R3 grid)
- **Two concrete visible improvements:**
  1. Trunk and rear quarter shoulder cross-section is visibly crowned/rounded across the car width and rolls around the rear fender-to-tail corners instead of the previous flat slab with a hard crease; the rounded rear deck now reads as a continuous body surface while tail lamps, fascia, wing and diffuser stay aligned and legible.
  2. Hero red paint highlight is broader/softer across trunk, shoulders and wing (less sharpened plastic hot-patch), and the rear glass is tinted dusk-blue and subtly curved, catching a soft sky-reflection sheen distinct from both red paint and black trim/pillars.
- **Remaining telltales / not claimed:** roof, wing, pillars, fascia, lamps and wheels remain rounded-box/low-poly pieces; the rear-glass reflection is subtle and still darker than a photographic sky reflection; overall car remains stylized low-poly. No independent review or photorealism claim. Frame intervals were not measured; hybrid front/side hero views were not separately captured in the fixed scenario (fit bounded by geometry invariants + moving bend/underway frames).

## Final checks (all run from `/Users/markrogers/code/breakwater` after final edits)
- `node tests/harbor-car-geometry.mjs` → **CAR GEOMETRY PASS**, exit 0 (numbers above).
- `npm test` → **18 tests, 18 pass, 0 fail**, exit 0.
- `npm run typecheck` → exit 0.
- Explicit strict renderer `tsc --noEmit --strict ... src/main.ts src/view/{cars,textures,track,world}.ts` → exit 0.
- `npm run build` → exit 0.
- `node tests/harbor-smoke.mjs` → **HARBOR SMOKE PASS**, exit 0: all 12 PASS lines (native `webgpu / WebGPUBackend`, start/finish copy, nonblank grid mean 60.3/std 55.1/652 colors, ArrowUp speed 6.0 m/s/moved 3.4 m, ArrowRight steer −1.00/dyaw −0.288, changing render mean 60.9/std 53.8, Esc pause/resume, R reset, WASD, Space handbrake 6.3→3.1 m/s, blur auto-pause/Esc resume, no page/console errors).
- `node tests/harbor-evidence.mjs evidence/r3` → **HARBOR EVIDENCE PASS**, exit 0 (three captures above).
