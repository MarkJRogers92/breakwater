# R22 — translucent glass with cockpit depth, hazed ridgelines, calmer puddle layer

Lead changes in place; no simulation, controls, course or camera-following changes.

## Changes
- Car glass and interior (`src/view/cars.ts`):
  - `heroGlass` (and legacy `glass`) are now tinted translucent `MeshPhysicalNodeMaterial` (opacity 0.76,
    roughness 0.055, clearcoat 1, envMapIntensity 2.6, front-side, depth-write off) over dark
    cockpit geometry shared by all cars.
  - Shared cockpit meshes built in `makeShared`: front seats + headrests, rear bench, dash and steering
    wheel. Materials: matte charcoal cockpit `0x171b22` and fabric-like seats `0x323039`.
  - `HERO_COCKPIT` placement constants are exported and checked against the glass wedge/roof.
  - New opaque `mirrorGlass` material so the mirror face does not become see-through.
  - Rear-glass dusk reflection overlay opacity 0.55 → 0.45 (interior now visible).
  - Pre-change R21 baseline used opaque dark glass (`heroGlass` color 0x1c2d3b, env 1.65).
- Distant ridges (`src/view/world.ts`):
  - R22 colors warmed/desaturated into dusk haze with reduced contrast:
    - far `0xa48a96/0xb3969e` (was `0x9a8199/0xae8c93`)
    - mid `0x8f7887/0xa58b96` (was `0x7d6a86/0x9d7f8d`)
    - near `0x776777/0x977f8b` (was `0x675d78/0x917783`)
- Puddles (`src/view/track.ts`): dielectric water instead of metallic mirror —
  roughness 0.13, metalness 0.04, clearcoat 0.35, clearcoatRoughness 0.08, envMapIntensity 0.82,
  opacity 0.70 (was 0.045 / 0.62 / 1 / 0.025 / 1.9 / 0.92).
- Verification harness (`tests/harbor-evidence.mjs`): `--wheels` holds the steering check after a
  160 ms visual catch-up and brings the page to front; the earlier R22-test run failed only the right-lock
  assert before this adjustment, then passed both locks at ±0.550 rad.

## Geometry test additions
- `tests/harbor-car-geometry.mjs` now checks every corner of the cockpit parts (including tilt) stays
  inside the glass wedge, ahead of the rear glass, behind the windscreen and below the roof. A first
  run failed at seat bottom (hidden inside hull) and headrest top (poked the roof), so the headrest was
  lowered; final geometry PASS.

## Checks (observations)
- `node tests/harbor-car-geometry.mjs` → CAR GEOMETRY PASS (all invariants, wheel clearance, cockpit).
- strict renderer `tsc` → STRICT_OK; `npm run typecheck` → TYPECHECK_OK; `npm test` → 19/19 pass.
- `node tests/harbor-smoke.mjs` → HARBOR SMOKE PASS (active native WebGPU).
- `node tests/harbor-evidence.mjs evidence/r22 --wheels` → HARBOR EVIDENCE PASS; 7×1080p + crop, both
  locks +0.550/−0.550 rad. `evidence/r22-test/` was an intermediate failed-lock capture not accepted.

| Image | SHA-256 |
|---|---|
| grid | `2920c6ecc2a816c9442de493e65025c434fcca9557dddea21742027cae155f3f` |
| hero crop | `f6d5fd4257b600173c06f692897187f3871fcc7c7607aba5598d23bd4b880e31` |
| underway | `06a0e9e9449f4322929eb8e9b5c6d3ffd2a0c7dad6c860c031018eacdfa1e26a` |
| bend | `c4ce0a24099857c9e0184808fd207b235cb31de78956ba84dd7d1b04f3f1f4b0` |
| left straight | `e9d1044384b679c08d92c6c2dabcb5b59196ab51847895cf1e3aa99b96217777` |
| left lock | `8c104088a21cbf61df0e82fe93262c259180431f47f60debe97a8ca42033e725` |
| right straight | `1c4757c80a55430c6ff818267c071d27220373cbb966cce051a02dd9167868f3` |
| right lock | `747fd0baac1dab5caf1f828f45efe7bad1feec9ce7922c0e00936f17adc0b7bc` |

## Visible before/after
- `evidence/r21/harbor-hero-crop-600x480.png` → `evidence/r22/harbor-hero-crop-600x480.png`:
  rear glass now shows seat/headrest silhouettes under a softer dusk sheen.
- `evidence/r21/harbor-right-straight-1920x1080.png` → `evidence/r22/harbor-right-straight-1920x1080.png`:
  cabin shows seats, headrests, dash and wheel instead of a black block.
- `evidence/r21/harbor-bend-1920x1080.png` → `evidence/r22/harbor-bend-1920x1080.png`:
  distant ridges are warmer/softer into haze; blue puddle sheen still present but less mirror-like.

## Independent reviews
- `r22-haze-ridges` (GPT Sol pro vision): all six PNGs seen. R22 ridges read as hazy mountains, not
  washed out; far crest nearly blends into peach sky while nearer ridge gives depth. Horizon sits more
  naturally behind city. No regression in cloud depth, road readability or HUD. Top remaining cue:
  broad electric-blue road hotspot; suggested halving peak cool road highlight while keeping warm
  reflections.
- `r22-glass-interior`: first Claude Sonnet pro attempt failed because Claude Code is not logged in;
  retried with GPT Sol pro vision (`ses_d73bc8299ffe0iZ4JW56x0fKGX`). All six PNGs seen. R22 cockpit
  reads as a cabin rather than black block; seats/headrests stay below roof and behind doors, wheel
  plausibly placed, no poke-through/floating; teal rival also gains cabin shapes (dash is a broad slab).
  Cue: sky/containers show through far-side glass as strongly as seats; reduce transmission. Hero crop
  shows an abrupt rectangular edge on the lower-left light band (possible reflection/compositing seam;
  sorting not confirmed). Motion unverified.

Leading to R23 refinements (opacity 0.76→0.84, darker tint, brighter seat values; hard painted gantry
rectangles removed from reflection texture; road wet roughness/env highlight reduced).
