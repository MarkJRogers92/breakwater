# R13 — lofted hero roof, door character line, matched hero crop

## Trigger
R12 review (`ses_d7dccb864ffeHbgH8F5uys0p5c`, Claude vision): taper/shoulder changes too subtle at full-frame
scale; car still blocky (flat panel shading, box-like silhouette). Asked for a tighter crop to judge shape.

## Scope changed
`src/view/cars.ts` (hero only unless noted):
- Hull cross-section: 12 half-section points (was 9) with a door character line at height fraction
  0.6–0.74 (`[0.978,0.6] [0.952,0.66] [0.982,0.74] [0.955,0.83]`); hull now 486 verts / 968 tris.
- Hull vertex shade: extra soft shadow band under the crease (−0.075, σ 0.03 in height fraction).
- New exported `heroRoofGeometry()`: lofted, crowned shell (9 stations z −0.80…0.26, 12-point profile),
  half-width 0.535 at the rear narrowing to ~0.47 at the windscreen header, y 1.340…1.428, darker flanks
  via vertex colour. Built in car space; `buildCar()` now positions only the rivals' shared box roof
  (`if (!hero) roof.position.set(0, 1.39, -0.27)`). This fixes the double-offset that existed in the
  unverified mid-R13 tree.
- Roof stripe y 1.44 → 1.432 (all cars) so it sits on the crowned roof.

`tests/harbor-car-geometry.mjs`: heroRoof assertions — finite normals, > 80 verts, rear→header taper
> 0.04 m, y within 1.32–1.46 with ≥ 0.06 m crown (guards against double offset), z spans the glass tops,
roof edge covers the glass top width, colour attribute present.

`tests/harbor-evidence.mjs`: also writes `harbor-hero-crop-600x480.png` (clip x 540, y 520, 600×480) from
the stationary grid frame — the same window as the manual R12 crop (`sips --cropOffset 520 540`).

No change to physics, world, camera, lighting, tail, wing, wheels, controls or earlier evidence.

## Checks (after final edit)
- `node tests/harbor-car-geometry.mjs` → CAR GEOMETRY PASS (hull 486 v / 968 tris; cabin 140 v; overlay
  66 v; hero roof 110 v, y 1.340..1.428, half-width 0.54 → 0.47).
- strict renderer `tsc` → TSC_OK; `npm run typecheck` → exit 0; `npm test` → 18 pass, 0 fail.
- `node tests/harbor-smoke.mjs` → HARBOR SMOKE PASS.
- `node tests/harbor-evidence.mjs evidence/r13` → HARBOR EVIDENCE PASS.
  - grid 1920×1080 sha256 `cdd45075ce8e0075629cdb9d375ff4913cf2eadcb87948621f7ca9d762913105`
  - hero crop 600×480 sha256 `fc939bcea464a76997f678e8fff1e5b02dc1a0f5633cd48ce909fd7e00e47cc1`
  - R12 grid `0a76201c…` and R12 crop `9f074df1…` unchanged.

## Observed (lead, crop vs R12 crop)
- Roof sits on the glass at the correct height; the front edge is now a rounded crowned header rather
  than a square slab end; stripe sits on it; no floating roof.
- Side crease is not obviously visible from this rear-three-quarter camera.
- Remaining: rear bumper/valance still reads as a stacked box, tail lamps are flat bars, black diffuser
  fins look toy-like, wing posts are plain blocks, paint is uniformly saturated.

Vision check: `r13-roof-crease` (GPT, `ses_d7dbf4972ffeH22nUgp252LipD`).

## Review (`ses_d7dbf4972ffeH22nUgp252LipD`, GPT vision — R12 crop vs R13 crop)
- Both crops opened. Roof reads more crowned and shaped than R12's flat slab; meets glass and rails
  cleanly with no gap, floating, poke-through or z-fighting; stripe stays on the roof. No new artifact.
- Side crease/shadow band not clearly visible from this rear-three-quarter view.
- Not photographic. Biggest remaining cue in this crop: oversized, sharply geometric rear wing and its
  blocky supports.
