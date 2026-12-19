# R16 — multi-agent round: hero paint + mirrors, harbor environment, steered front-force physics

## How the round ran
User asked for improvement passes with multiple agents. The chat's workflow plan rejects new write tasks
(`bw-polish` at its 3-attempt cap; new write task IDs cannot be registered), so write-capable workers
could not be launched. Parallel read-only agents produced exact patches; the lead applied them, made the
paint/mirror change directly, and ran all checks on the combined tree.
- `r16-env-plan` — GPT Sol 6.2 pro reviewer (`ses_d78669bfeffeaxj7VnLLqOUyxL`): environment + world.ts patches.
- `r16-physics-plan` — Claude Sonnet pro reviewer (`ses_d7866827cffeBH9wV8IZ4p30Y0`): physics fix + tests.
- Lead (Claude Opus): paint nodes, mirrors, integration, test retuning, verification.

## Changes
### Car (`src/view/cars.ts`, hero only)
- New `HERO_PAINT` + `applyHeroPaintNodes()`: roughness 0.36→0.38, clearcoat 0.78→0.74, clearcoat roughness
  0.22→0.27; TSL `roughnessNode` = base + 0.06·`mx_noise_float(positionLocal·2.3)` (clamped 0.2–0.6);
  `clearcoatRoughnessNode` = base + 0.045·noise(positionLocal·95) (orange peel) + 0.03·panel (clamped
  0.12–0.45). Object-space, so no UVs needed on the lofted meshes.
- Mirrors: ellipsoid pod `SphereGeometry(1,20,12).scale(0.07,0.04,0.062)` at (±0.86, 0.99, 0.47), toed in
  0.12 rad, on a 16 mm stalk from the door; dark elliptical `heroGlass` disc on the rear face.
### Physics (`src/sim/race.ts`)
- Clipped front wheel-frame force fully rotated into the body frame:
  `fxFBody = fxF·cos − fyF·sin`, `fyFBody = fyF·cos + fxF·sin`; latF/aLong/yawAccel use them. Previously
  `fxF·sinδ` was dropped from lateral force and yaw and `fxF` was not scaled by cosδ (Neon finding).
### Tests (`tests/sim-core.test.ts`)
- Brake allocation now asserts `frontBiased.decel > rearOnly.decel·1.4` and `> frontOnly.decel·0.85`.
- New test: one step from rest at full throttle, steer ±1 → vLat > 2e-4 (measured ≈ 7.1e-4; old frame gave
  0 by analysis — not re-run on old code), yawRate > 1e-4 toward the steer side, exact mirror symmetry.
  Thresholds lowered from the proposal's 1e-3/5e-4 after measuring.
- Slingshot "wall" scenario yank `{throttle 1, steer −1}` → `{throttle 1, steer −0.6}`: with the fix, full
  lock spun the car before the rail (events `start,fail:spin,wall`). Pending code review on legitimacy.
### Environment
- `world.ts`: container corner posts flush/proud (offset 0.07→0.045, size 0.11→0.15); ship/yard detail
  batches `cast: false`; pallet crates resized/repositioned to sit inside the 1.3×1.1 deck without
  intersecting; `weatherContainerColor()` per-container fade/tint/shade (seeded rng 0x5a1b7 / 0xc07a7);
  lamp-pool opacity 0.52→0.40; fog `FogExp2(0x817080, 0.0021)` → `(0x897684, 0.0025)`.
- `textures.ts` `makeAsphaltTextures`: periodic wetness field; wet albedo darker (−22) with less grain;
  roughness `218 − wet·182` (min 36).
- `track.ts`: start-lamp lens z −0.3 → −0.306 (was coplanar with housing face → speckled lamps).

## Checks (combined tree, after final edit)
- `node tests/harbor-car-geometry.mjs` → CAR GEOMETRY PASS.
- strict renderer `tsc` → TSC_OK; `npm run typecheck` → TYPECHECK_OK.
- `npm test` → 19 tests, 19 pass, 0 fail.
- `node tests/harbor-smoke.mjs` → HARBOR SMOKE PASS.
- `node tests/harbor-evidence.mjs evidence/r16` → HARBOR EVIDENCE PASS (bend capture now at 20.4 m/s vs
  22.7 in R15 — the scripted driver responds to the physics change).
  - grid `a33b3ff2718e9310335e849190e069633720ce5223976230c2b961ea1139ce0e`
  - hero crop `40044fb44d5aca33cdedadd892d2fe08e9ebf35941a1bd8c19caa7925e2f5a79`
  - underway `d15ca513f330e9911f88f2a6bab76e7a019d322a28b4a9eb5b7dbce845d648ff`
  - bend `8ff164997115cea3795f35029df33de6a133f9aa004176b01b0c243ba211c10d`
- Paint-only intermediate capture: `evidence/r16-paint/` (HARBOR SMOKE + EVIDENCE PASS before env/physics).

## Reviews
- `r16-car-crop` (GPT vision, `ses_d78615ab2ffe5GnMo0g25rBWj0`): trunk/deck highlights somewhat softer and
  less plasticky; no sparkle, banding or blotchy noise; mirror less tab-like but hard to read at this size.
  Not photographic — biggest cue: very clean, uniformly smooth rear surfaces and sharp simplified panels.
- `r16-scene` (Claude vision, `ses_d7861443cffe6nOroS2Dkfq6G4`, underway + bend R15 vs R16): road slightly
  darker/smoother with softer pool, damp read modest on the straight but clearly wetter glossy highlight
  in the bend; small aerial-perspective gain (horizon still washed out); container stacks show more tonal
  variation and visible corner ribs but still read as colour-coded blocks; signs and lines legible; no
  artifacts. Bend pair confounded: R16 frame contains two AI cars absent in R15 (physics change shifts
  the race). Not photographic — biggest cue: stylised low-poly vehicles (incl. rivals) and flat-shaded
  props; second: missing contact shadow/AO under cars and along kerbs.
- `r16-physics-review` (GPT Sol pro, code, `ses_d78612020ffeMeV2QEvFJ6ja36`): **ACCEPT**, no confirmed defects.
  Rotation correct for +right steer; clip stays in wheel frame; slip angles, load transfer, AI pursuit and
  snapshots don't consume wheel-frame forces. New launch test discriminates (old code: vLat = yaw = 0; new
  ≈ 7.1e-4 m/s, 4.9e-4 rad/s). Wall-scenario −0.6 lock still exercises "rail hit kills attempt"; extra yaw
  0.24–0.37 rad/s² at 20–25 m/s plausibly changes which threshold trips first, not evidence of instability.
  Closes the two open Neon physics findings (race.ts 387-412, sim-core.test.ts 248-272).
