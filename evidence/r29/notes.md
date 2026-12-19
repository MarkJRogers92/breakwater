# R29 — C-pillar sail panels, glass-aligned pillars, roof stripe restored

Follow-up to R28 review (clear improvement, minor A-pillar base spike, thin C-pillar / boxy side glass).

## Changes
- Added `heroQuarterGeometry(side)` and shared `heroQuarterR/L`: body-colour triangular sail panels on
  each side, 6 mm outside the side-glass plane, from roof rear corner `(xT+0.006, yT+0.002, zTR)` down to
  beltline between `zTR−0.36` and `zBR`. They thicken the C-pillar and taper the rear quarter glass edge.
  Test `quarter±1` checks outward normals, 4–10 mm gap to glass plane, and corner coverage.
- Pillars now run exactly along the side-glass edges instead of hull-derived feet:
  - A pillar base `(xB+0.002, yB, zBF)` → top `(xT+0.002, yT+0.012, zTF)`, width 0.052.
  - C pillar base `(xB+0.002, yB, zBR)` → top `(xT+0.002, yT+0.012, zTR)`, width 0.06 (sail panel adds depth).
  - B pillar base `(xB+0.006, yB, -0.35)` → top `(xT+0.006, yT+0.012, -0.35)`, width 0.022, thickness 0.014.
  This removes the small A-pillar spike below the cowl.
- Restored roof accent stripe after lowering the roof: paint node threshold 1.398/1.41 → 1.30/1.32
  (old threshold was above the new roof max y 1.384, so the stripe had disappeared in R28 captures).

## Checks
- `node tests/harbor-car-geometry.mjs` → PASS (includes new quarter panels).
- strict renderer `tsc` PASS; `npm run typecheck` PASS; `npm test` 19/19; native WebGPU smoke PASS.
- `node tests/harbor-evidence.mjs evidence/r29 --front --wheels` → PASS; locks +0.550/−0.550 rad;
  9×1080p + crop.

| Image | SHA-256 |
|---|---|
| grid | `0474f9d65900570e365c42d91a17d28d1b937964d273c27a07468159804e4eb6` |
| hero crop | `4f6337cbb05c51d8071f859e8e0d6100765d3fb28ed3e0f62048c162cf1d20b9` |
| underway | `dedb0ce66facedc72268241b26c5eb75ab60fecdf94d948101c528788f16826e` |
| bend | `9c7be1ab4bd994b4d82de29da748f277021041497152a70c8a3144c2ac737777` |
| front | `89bf463579042bbc9760aeda3d63ea8a2bb29864b6057d385b128378806cad91` |
| left straight | `92efca54fdbd9e35939c0b510a52669717a705709672abe76281b74c670779a7` |
| left lock | `e6e30bdbd967400c117101d6a6a835fb122a7b5b9243c3b9e32c18ff6be09df3` |
| right straight | `c55580e812e0dcff6d2e02e54d56d21186c99225749432503f2c0ee827717f53` |
| right lock | `6ced4faed10ef3a14a6e0df39be9758b2f738b7defe536197fe53396ed38e29f` |
