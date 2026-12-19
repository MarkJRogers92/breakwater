# R9 — hero wing endplates in body colour, rocker shading on the hull

## Trigger
R8 review (`ses_d7dd2c162ffenY4BjFMbBUNr7o`, Claude vision): lower greenhouse in the right direction but
small at frame scale; biggest remaining cue was the blocky slab body with flat uniform paint and white
spoiler endplates that looked detached.

## Scope changed (`src/view/cars.ts`, hero-only via the existing `hero` flag)
- Wing endplates: hero uses `RoundedBoxGeometry(0.03, 0.16, 0.34, 2, 0.012)` in `bodyMat` (was a cream
  `accentMat` box); rivals keep cream boxes.
- Hero hull vertex colours (`heroHullGeometry`): per-vertex grey shade, 0.985 at the deck falling to about
  0.63 at the rocker (`1 − 0.36·low`), plus ±0.03 panel drift along z; end-cap centres included.
  `bodyMat` enables `vertexColors` for the hero only (rivals' hull has no colour attribute).
- `tests/harbor-car-geometry.mjs`: asserts the colour attribute exists, values sit in [0.5, 1], and the
  rocker band (y < 0.42) averages > 0.15 darker than the deck band (y > 0.9).
- No change to physics, world, camera, lighting, controls, tail, glass, wheels, or earlier evidence.

## Checks (after final edit)
- `node tests/harbor-car-geometry.mjs` → pass (hull 354 v / 704 tris; cabin 140 v; overlay 66 v; wing bounds;
  rocker darker than deck).
- strict renderer `tsc` → exit 0. `npm test` → 18 pass, 0 fail.
- `node tests/harbor-smoke.mjs` → HARBOR SMOKE PASS, exit 0.
- `node tests/harbor-evidence.mjs evidence/r9` → HARBOR EVIDENCE PASS, exit 0.
  - `evidence/r9/harbor-grid-1920x1080.png` 1920×1080 sha256 `7107431af1ee55703d17045639b6242da22c0cb38283785a9d7bafb693aef258`
  - R8 grid unchanged sha256 `c055eda7…` (1920×1080).

## Observed in R9 grid vs R8
- Endplates are red like the wing; the cream tabs that read detached are gone.
- Lower body sides and rocker are slightly darker than the deck, visible around the wheel arches and
  under the tail; the difference is subtle at this framing.
- Remaining: the body is still the same lofted shell, pillars/wing are rounded boxes, the harbor is
  simplified, and the top-of-deck paint is still even. Vision check queued (`r9-hero-paint`, GPT).
