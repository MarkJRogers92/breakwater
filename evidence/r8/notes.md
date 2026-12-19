# R8 — lower, narrower greenhouse

## Trigger
R7 review (`ses_d7dd41605ffeADU054ZorpfrAK`): darker contact shadow and slightly more tyre-like wheels
confirmed; car still not photographic — biggest cue the simplified body silhouette, tall boxy greenhouse.

## Scope changed (`src/view/cars.ts`)
- Cabin top lowered and narrowed: `CABIN_XT` 0.595 → 0.56, `CABIN_YT` 1.46 → 1.40 (hero cabin and the
  shared rival `cabinGeometry()` both use these values so glass still meets the pillars).
- Roof: `RoundedBoxGeometry(1.19, 0.09, 1.04, 2, 0.041)` (was 1.3 wide); roof position y 1.48 → 1.42;
  roof stripe y 1.53 → 1.47.
- Pillars and roof rails re-aimed at the lower/narrower glass: A/C pillars end at (±0.565, 1.402, ±z),
  B pillar at (±0.575, 1.402, −0.38), roof rails at (±0.56, 1.447, 0.13…−0.86) radius 0.03.
- No change to hulls, glass materials, reflection overlay, wing, tail, wheels, physics, world, camera,
  lighting, controls, or earlier evidence. Rivals share the lowered greenhouse (pillars/roof were already shared).

## Checks (after final edit)
- `node tests/harbor-car-geometry.mjs` → pass (hull 354 v / 704 tris; cabin 140 v; overlay 66 v; wing bounds).
- strict renderer `tsc` → exit 0. `npm test` → 18 pass, 0 fail.
- `node tests/harbor-smoke.mjs` → HARBOR SMOKE PASS, exit 0.
- `node tests/harbor-evidence.mjs evidence/r8` → HARBOR EVIDENCE PASS, exit 0.
  - `evidence/r8/harbor-grid-1920x1080.png` 1920×1080 sha256 `c055eda7e78fc1135a4aa1763bc25802021617ca6764c0bf0f998c25d72c8281`
  - R7 grid unchanged sha256 `d9f05cfe…` (1920×1080).

## Observed in R8 grid vs R7
- The cabin is visibly lower and tapers inward more; roof stripe and roof width follow.
- Pillars and roof rails still land on the glass edge; no gap or floating trim seen at this view.
- Remaining: body is still the same lofted surface with rounded-box details, flat bright red paint and
  a simplified harbor backdrop. Vision check queued (`r8-greenhouse`, Claude).
