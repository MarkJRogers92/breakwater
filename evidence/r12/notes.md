# R12 — more tapered greenhouse + sculpted rear shoulder

## Trigger
R11 review (`ses_d7dce0ed4ffeMmUJglJm9fS6M7`, GPT vision): haunch fuller/rounder and arch lips fit, but
from the rear the body still read largely as a straight-sided slab; next cue was a more tapered cabin
and a sculpted shoulder-to-rear-quarter transition.

## Scope changed (`src/view/cars.ts`)
- Greenhouse (`CABIN_*` and the rival `cabinGeometry()` constants kept in sync):
  - top half-width 0.56 → 0.515; top height 1.40 → 1.37.
  - windscreen top z 0.1 → 0.2 and rear-glass top z −0.84 → −0.74, so both screens are longer/raked.
  - `REAR_GLASS_NORMAL` updated to the new rear-glass slope: [0, 0.774, −0.633].
- Roof: `RoundedBoxGeometry(1.07, 0.09, 1.0, 2, 0.041)`, position y 1.42 → 1.39, z −0.37 → −0.27;
  roof stripe z −0.37 → −0.27, y 1.47 → 1.44.
- Pillars re-aimed at the narrower/lower roof edge: A/C pillar tops (±0.52, 1.375) at z 0.21 / −0.75,
  B pillar top (±0.53, 1.375, −0.38); roof rails at (±0.515, 1.418, 0.19…−0.76).
- Hero hull: upper-body shoulder tuck over the haunch — `px` multiplied by
  `1 − 0.085 · smoothstep(half[1], 0.55, 0.95) · exp(−(z + 1.15)² / (2·0.55²))`. Lower flank keeps the
  haunch width, so the rear quarter tapers from a wide hip into a narrower deck edge.
- `tests/harbor-car-geometry.mjs`: reflection overlay matching now uses z < −0.7 (rear glass now starts
  at z ≈ −0.74 instead of −0.84); new assertions for tapered cabin (belt−roof > 0.22 m, roof edge
  < 0.54 m) and shoulder tuck (rear flank > shoulder by > 0.05 m).
- No change to physics, world, camera, lighting, tail, wing, wheels, controls, or earlier evidence.
- Rivals share the narrower/lower greenhouse, roof and pillars (already shared geometry).

## Checks (after final edit)
- `node tests/harbor-car-geometry.mjs` → pass (hull 354 v / 704 tris, crown 0.063 m, tail half-width
  0.753 m; cabin 140 v, rear crown 0.058 m, bow 0.043 m; overlay 66 v; tapered cabin & shoulder tuck).
- strict renderer `tsc` → exit 0. `npm test` → 18 pass, 0 fail.
- `node tests/harbor-smoke.mjs` → HARBOR SMOKE PASS, exit 0.
- `node tests/harbor-evidence.mjs evidence/r12` → HARBOR EVIDENCE PASS, exit 0.
  - `evidence/r12/harbor-grid-1920x1080.png` 1920×1080 sha256 `0a76201c5e1b19912518e70291bacf606998f048bab1ea58378117798e62cf4c`
  - R11 grid unchanged sha256 `d2462dd3…` (1920×1080).

## Observed in R12 grid vs R11
- Cabin roof is visibly narrower and sits lower; the rear glass is longer and more raked, reading as a
  fastback screen rather than an upright box; windscreen/pillars/rails/stripe still meet the glass.
- Hero rear quarter now has a softer shoulder roll above a wider flank; at full-frame scale the change
  is modest but the body edges are less brick-like.
- Remaining: pillars/roof/wing are still rounded boxes, front lamp/grille details are simple, harbor
  simplified.

## Review (`ses_d7dccb864ffeHbgH8F5uys0p5c`, Claude vision — R11 vs R12)
- Both frames opened directly; scene/HUD/camera match. At 1080p the car is ~400×350 px.
- Greenhouse slightly narrower and windscreen rakes a bit more, but subtle at this scale; not clearly
  coupe-like without a close crop. Rear shoulder still reads as a fairly vertical wall with light top
  rounding — hip-to-shoulder sculpt not confidently visible at this size.
- Roof, pillars and stripe appear attached; no obvious floating/poking or artifacts at this scale.
- Not photographic: still reads as stylized low-poly toy (flat panel shading, simple glass, blocky
  silhouette). Biggest remaining hero cue: hull and cabin silhouette; shading/panel detail next.
