# R10 — hero coupe plan shape: fuller rear haunches, narrower waist

## Trigger
R9 review (`ses_d7dd16a4effe656Uf8JkThqIpF`, GPT vision): endplates now read as part of the car and the
rocker shade helps; biggest remaining cue the simplified blocky body. Both families have repeatedly
pointed at the silhouette, so this pass changes the hero hull's plan shape rather than trim.

## Scope changed (`src/view/cars.ts`)
- `heroHullGeometry()` width factor: base half-width 0.865 → 0.843, multiplied by
  - rear haunch `1 + 0.033·exp(−(z+1.32)²/(2·0.6²))` (fuller over the driven axle),
  - waist `1 − 0.028·exp(−(z−0.05)²/(2·0.7²)) − 0.02·exp(−(z−1.25)²/(2·0.55²))` (doors and nose slimmer).
- `tests/harbor-car-geometry.mjs`: new assertion that the rear haunch band (z −1.6…−1.05) is > 0.015 m
  wider than the door waist band (z −0.4…0.4); existing width/tail/crown bounds still pass.
- Hero only; rivals, tail, glass, wing, wheels, physics, world, camera, lighting unchanged.

## Checks (after final edit)
- `node tests/harbor-car-geometry.mjs` → pass (hull 354 v / 704 tris, tail half-width 0.760 m, haunch > waist).
- strict renderer `tsc` → exit 0. `npm test` → 18 pass, 0 fail.
- `node tests/harbor-smoke.mjs` → HARBOR SMOKE PASS, exit 0.
- `node tests/harbor-evidence.mjs evidence/r10` → HARBOR EVIDENCE PASS, exit 0.
  - `evidence/r10/harbor-grid-1920x1080.png` 1920×1080 sha256 `90c40a554c02d1db2764a2ffc32eda029eac4a8a85fb475d678af5ce703e94c1`
  - R9 grid unchanged sha256 `7107431a…` (1920×1080).

## Observed in R10 grid vs R9
- The body now swells slightly over the rear wheels and narrows toward the doors and nose; from the
  chase view the rear quarter reads a little wider relative to the roof and waist.
- Tail, lamps, valance and arches still line up; no gap or poking panel seen at this view.
- Remaining: change is subtle at 1080p frame scale; roof/pillars/wing are still rounded boxes and the
  harbor remains simplified. Vision check queued (`r10-haunch`, Claude).
