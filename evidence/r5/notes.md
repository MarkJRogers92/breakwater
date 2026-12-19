# R5 — hero rear underbody: painted valance, recessed tailpipes, slimmer lamp gasket

## Trigger
R4 independent review (Claude, `ses_d7dd86f7dffesIEEV4PXtJqsK6`): glass gradient and painted tail
panel worked; biggest remaining non-photographic cue was the black bumper slab and two grey chrome
stubs that read as detached balls behind the bumper.

## Scope changed (`src/view/cars.ts`, hero-only via the existing `hero` flag)
- Rear diffuser: hero uses a 1.54 × 0.15 × 0.30 rounded valance in `bodyMat` (rot x 0.17, y 0.385,
  z −2.045) plus a narrower 1.05-wide charcoal insert (y 0.318, z −2.085) so paint wraps the insert;
  hero vanes are `darkMetal` at x −0.4/0/0.4. Rivals keep the original black 1.60 × 0.126 × 0.37 slab
  and light vanes.
- Exhaust: hero uses two open-ended dark-metal pipes (r 0.047, length 0.11) at ±0.36, y 0.325,
  z −2.105 with black bore discs at z −2.161; rivals keep chrome cylinders.
- Tail-lamp gasket scale reduced from (0.93, 0.62, 0.85) to (0.92, 0.5, 0.75).
- No change to physics, world/track, camera, lighting, controls, rivals' look, or earlier evidence.

## Checks (after final edit)
- `node tests/harbor-car-geometry.mjs` → exit 0 (hull 354 v, cabin 140 v, overlay 66 v).
- explicit strict renderer `tsc` → exit 0.
- `npm test` → 18 pass, 0 fail, exit 0; `npm run typecheck` → exit 0.
- `node tests/harbor-smoke.mjs` → HARBOR SMOKE PASS, exit 0 (no page/console errors).
- `node tests/harbor-evidence.mjs evidence/r5` → HARBOR EVIDENCE PASS, exit 0.
  - `evidence/r5/harbor-grid-1920x1080.png` — 1920×1080, sha256 `855391646714c165d80110764ae6d5dcc9e2121df0e48af0360a2c07905e21ff`
  - R4 grid unchanged: sha256 `4b4713ff…` (1920×1080).

## Observed in R5 grid vs R4
- The wide black slab under the tail is gone; a painted red lower valance now continues the tail panel,
  with a narrow dark insert and dark fins beneath it.
- The two bright chrome stubs are gone; only recessed dark pipes are faintly visible under the valance.
- Lamp gasket outline is thinner around the three red lenses.
- Remaining: the valance still reads as a fairly bright, rounded red lip; wing, roof, wheels and
  harbor detail remain stylized. Independent check queued (`r5-hero-rear`, GPT vision).
