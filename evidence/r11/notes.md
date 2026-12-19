# R11 — bolder rear haunches and arch-flare fit

## Trigger
R10 review (`ses_d7dd05683ffe5MdNbq0et2Sw6J`, Claude vision): the +3.3% haunch was not visible at
full-frame scale; car still read as a boxy straight-sided slab with a flat rear shoulder. Asked for a
rounder tapered rear shoulder and stronger wheel-arch shape.

## Scope changed (`src/view/cars.ts`, hero-only)
- Plan shape: base half-width 0.843 → 0.81; rear haunch +3.3% → +10% at z ≈ −1.32; waist −3.0% at
  doors and −2.5% at nose. Overall widest point moves to the rear haunch (~0.875 m).
- Cross-section: shoulder points rounded/inset — `[0.97,0.2]`, `[0.972,0.77]`, `[0.87,0.905]`,
  `[0.54,0.955]`, giving a taller crown (~0.063 m vs 0.049 m) and a softer shoulder line.
- Arch lips on the hero follow the new body: rear lip x 0.862 → 0.893, front 0.862 → 0.845; rivals
  keep 0.862.
- `tests/harbor-car-geometry.mjs`: width bound now 0.85–0.91 ("rear haunch width"), haunch-vs-waist
  assertion tightened to > 0.06 m.
- No change to tail, lamps, valance, wing, wheels' track, glass, physics, world, camera, lighting.

## Checks (after final edit)
- `node tests/harbor-car-geometry.mjs` → pass (hull 354 v / 704 tris, crown 0.063 m, tail half-width
  0.753 m; cabin 140 v; overlay 66 v; haunch > waist by > 0.06 m).
- strict renderer `tsc` → exit 0. `npm test` → 18 pass, 0 fail.
- `node tests/harbor-smoke.mjs` → HARBOR SMOKE PASS, exit 0.
- `node tests/harbor-evidence.mjs evidence/r11` → HARBOR EVIDENCE PASS, exit 0.
  - `evidence/r11/harbor-grid-1920x1080.png` 1920×1080 sha256 `d2462dd38472b9ace15b00ce3db9518685749e25ddc1cf2e9a3bc0bec2cbdcbb`
  - R10 grid unchanged sha256 `90c40a55…` (1920×1080).

## Observed in R11 grid vs R10
- Rear quarter is wider than the doors and the shoulder line is softer; arch lips sit out on the flare.
- No visible gap/clipping at this view. Remaining: pillars/roof/wing are rounded boxes, paint is still
  fairly even on the deck, harbor simplified.

## Review (`ses_d7dce0ed4ffeMmUJglJm9fS6M7`, GPT vision — R10 vs R11)
- Rear haunch reads fuller and more rounded; arch lips hug the body with no visible gap, clipping or
  floating. No shoulder, deck, tail or glass artifact in either frame.
- From this rear view the haunch is not clearly wider than the doors; body still reads largely as a
  straight-sided slab, and the car is still not photographic (angular surfaces, exaggerated spoiler,
  simple lights).
- Next cue: more tapered cabin and a sculpted shoulder-to-rear-quarter transition.
