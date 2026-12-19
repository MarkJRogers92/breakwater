# R7 — tyre rubber detail and stronger ground contact

## Trigger
R6 review (`ses_d7dd5a20effedZyRrrt8vNIRTE`, Claude vision): tail join and tucked wing confirmed;
biggest remaining cues were a boxy body, wheels reading as dark blocks with no sidewall/tread, and
a weak contact shadow making the car feel pasted on the road.

## Scope changed
- `src/view/textures.ts`:
  - new `makeTyreTexture()` — 256×128 procedural tread: 24 alternating lateral blocks, two
    circumferential grooves, scuffed shoulder flecks; sRGB, wrapped in u, clamped in v.
  - `makeShadowBlobTexture()` — body blob alpha 0.57 → 0.78 (slightly wider 1.50 × 2.52), each of the
    four tyre patches 0.76 → 0.94.
- `src/view/cars.ts`:
  - shared tyre material now uses the tread map (`color 0xffffff`), roughness 0.9; new matte
    `sidewall` material (`0x23262a`, roughness 0.84).
  - `makeWheel()`: tyre cylinder 24 → 32 radial segments; new outer-face `RingGeometry` sidewall
    (radius 0.63–0.985 × wheel radius) rotated to face outward on each side and added to the spin group.
- Applies to all four cars (shared wheel/shadow assets); no change to physics, world, camera, lighting,
  controls, hero-only tail/glass work, or earlier evidence.

## Checks (after final edit)
- `node tests/harbor-car-geometry.mjs` → pass (hull 354 v / 704 tris; cabin 140 v; overlay 66 v; wing bounds).
- strict renderer `tsc` → exit 0. `npm test` → 18 pass, 0 fail. `npm run typecheck` → exit 0.
- `node tests/harbor-smoke.mjs` → HARBOR SMOKE PASS, exit 0.
- `node tests/harbor-evidence.mjs evidence/r7` → HARBOR EVIDENCE PASS, exit 0.
  - `evidence/r7/harbor-grid-1920x1080.png` 1920×1080 sha256 `d9f05cfee47286508c3aa48f1cc631eb45f0039d61bc772a50a2089989fb0e9f`
  - R6 grid unchanged sha256 `23ddbf58…` (1920×1080).

## Observed in R7 grid vs R6
- Hero wheels show a lighter grey matte sidewall ring inside the dark tread band; rims and spokes
  stay legible; wheel edge is rounder (32 segments).
- Shadow under the car body and beneath each tyre is noticeably darker and more grounded.
- Remaining: tall boxy greenhouse/roof, blunt rounded-box pillars, uniformly bright red paint, and a
  simplified harbor. Vision check queued (`r7-hero-wheels-ground`, GPT).
