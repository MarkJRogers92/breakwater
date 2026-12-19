# R6 — hero tail join closed, tighter rear wing

## Trigger
R5 review (`ses_d7dd70d17ffemO54WbqZwB5WBa`, GPT vision): valance still read as a detached red bar with
a dark gap beneath the body; biggest remaining cue was the toy-like blocky body and oversized wing.

## Scope changed (`src/view/cars.ts`, hero-only)
- Valance: raised to y 0.50 and made taller (1.50 × 0.24 × 0.26, r 0.065, z −2.06) so its top meets the
  painted tail panel; insert moved down (y 0.355, z −2.105); hero vanes at y 0.33, z −2.125.
- Wing: new exported `heroWingGeometry()` = RoundedBoxGeometry(1.46, 0.055, 0.30, 3, 0.024) replacing the
  shared 1.72 × 0.065 × 0.36 slab for the hero only; hero wing at y 1.215, z −1.97; posts
  0.045 × 0.30 × 0.13 at ±0.42, y 1.10, z −1.93; endplates 0.028 × 0.16 × 0.34 at ±0.735, y 1.215, z −1.97.
- Rivals keep the original wing, posts, endplates, diffuser, valance and exhausts.
- `tests/harbor-car-geometry.mjs`: added wing span/thickness/chord bounds.

## Checks (after final edit)
- `node tests/harbor-car-geometry.mjs` → pass (hull 354 v / 704 tris; cabin 140 v; overlay 66 v; wing bounds pass).
- strict renderer `tsc` → exit 0. `npm test` → 18 pass, 0 fail. `npm run typecheck` → exit 0.
- `node tests/harbor-smoke.mjs` → HARBOR SMOKE PASS, exit 0.
- `node tests/harbor-evidence.mjs evidence/r6` → HARBOR EVIDENCE PASS, exit 0.
  - `evidence/r6/harbor-grid-1920x1080.png` 1920×1080 sha256 `23ddbf58395eab332b28877e4eff83698808c395ca99bb98275cbde19f8b4974`
  - R5 grid unchanged sha256 `85539164…` (1920×1080).

## Observed in R6 grid vs R5
- The dark gap between tail panel and valance is gone; the red valance now continues the tail down to
  the dark insert and fins, which read as a lower diffuser under painted bodywork.
- The wing is visibly narrower and sits lower; endplates are thinner, and the wing no longer overhangs
  the body width.
- Remaining: car body still reads as a low-poly stylized shape with rounded boxes for roof/pillars and
  simple wheels; harbor remains simplified. Vision check queued (`r6-hero-tail-wing`, Claude).
