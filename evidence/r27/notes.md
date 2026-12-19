# R27 — GT-style car refinement (brighter blue hero, softer headlamps)

Follow-up to the R26 restyle review; final verified checkpoint.

## Changes
- Hero blue `0x1e62a8` → `0x2a72bd`, metalness 0.72 → 0.68 so it reads more clearly as blue at dusk.
- Headlight lens geometry 0.27×0.025 → 0.30×0.032 m, housing height 0.045 → 0.05 m, lens y +0.030.
- Headlight material `emissive 0xffd9a8` at intensity 2.6 (was `0xffe4b4` at 4.8) to stop the white
  blow-out slashes seen in the R26 front/bend frames.

## Checks
- `node tests/harbor-car-geometry.mjs` PASS; strict renderer `tsc` PASS; `npm run typecheck` PASS;
  `npm test` 19/19; `node tests/harbor-smoke.mjs` PASS.
- `node tests/harbor-evidence.mjs evidence/r27 --front --wheels` PASS. Locks +0.550/−0.550 rad.
- 8×1920×1080 + 600×480 crop.

| Image | SHA-256 |
|---|---|
| grid | `389afdfa904af735abee6e615eb3bf17b8de10fa26a085029fc3e07767b91b93` |
| hero crop | `31bdcf29406f34b2a0ca53f089b9a23ef0b95d3ea7e420ccbd435e5ae82c9db4` |
| underway | `8f55a9a66af081afcc5b75bd4181f29f4d300c90ae24d63427a4c055f2912e37` |
| bend | `e06343a487cd87a6ef15248227ebc896dc96b454586914b84d1fbb7eed9a6ee4` |
| front | `e57f7e11477d46f7b1142a36881850c384b48359bf0fdf0cb014bb7eee3f03c5` |
| left straight | `7c040e1cc848004bf7afdec14bd0f819415950b7cac6af8ec70d028e7a1e6614` |
| left lock | `75b5c6859b0496a28141cac6f275b47007736bf70f8acaa28c033ad3fc415a94` |
| right straight | `e46f9cd53ace29c85ee02a7d54c124e1e90fdcc46dda86583f836d2c61501e88` |
| right lock | `39e2d782650c4ee4321bdcbe4da9aa69b9d5d03fa901267b88298e6e95b5c63b` |

## Remaining cue (from R26 review)
The body silhouette/greenhouse still reads as a vintage rally coupe rather than a modern low, squared-off
wide-shouldered GT-R. A hull/roof/cabin reshape is the next major styling step; this pass only modernized
fascia, lamps, vents, rims and livery.
