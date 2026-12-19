# R2 — axle traction budget + quayside freight detail

## Scope changed
- `src/sim/race.ts` — per-axle friction-circle traction budget in `stepVehicle`.
- `tests/sim-core.test.ts` — 2 new deterministic public-API tests (prior 16 unchanged).
- `src/view/world.ts` — container corrugation details, quayside freight props, work-light pools, far warehouse facade layers; duplicate `farWarm`/`poolTex`/`glowTex` removed.
- `tests/harbor-evidence.mjs` — optional output directory via `[output-dir]` arg or `HARBOR_EVIDENCE_OUT` (default `evidence`; runner flags/controller unchanged).
- `evidence/r2/**` — fresh captures + this note; `PROGRESS.md` — R2 receipts.
- Untouched: `src/sim/car.ts`, `src/view/textures.ts`, `src/view/track.ts`, `src/view/cars.ts`, `src/main.ts`, package/lock/config files, `evidence/before/**`, `evidence/after/**`.

## Physics
Test-first RED on old `src/sim/race.ts`: 16 pass, 2 fail (lateral grip braking 10.38 vs coast 10.28 m/s²; front-only == all-rear decel 11.30; old braking decel 13.62 m/s² exceeds tyre μg).
New model: drive shared across axles by static load share, brakes split by `frontBrakeBias`, handbrake on rear; each axle's combined lateral + longitudinal demand is scaled as one vector into `tireGrip * Fz * load grip` using transferred/load-sensitive axle loads (stable clamp, floor `1e-3`). Drag/rolling stay outside the tyre clamp; taper, reverse, stop clamp, signs and fixed-step unchanged. No `CarSpec` values changed.
Hypothesis correction: with 62% front bias + forward load transfer, hard trail braking saturates the rear budget first, so heading rotation rises (0.40 vs 0.29 rad over 0.35 s) while spare lateral grip falls 23% (7.89 vs 10.28 m/s²), lateral movement falls 18% (0.99 vs 1.21 m), speed decel is 9.96 m/s² (< 12.88 μg+5%), max slip 0.27 rad, end yaw rate 1.60 rad/s, forward speed never below 15.3 m/s. Test measures lateral grip/movement, not heading rotation.
`npm test` → **18 pass, 0 fail** (handbrake drift, Slingshot success/spin/wall, AI lap/3-lap race, determinism/overtakes all still pass; Slingshot success peak slip 0.429).

## Scenery
- Yard and ship container stacks: instanced corrugated side ribs, top/bottom edge rails and corner posts added to the existing box stacks (`StampBatch`, shared unit geometry, bounded instancing).
- New props in two clusters (all outside the full course footprint = rail `halfWidth + 8.2` bank, checked across all 720 samples by probe):
  - North apron staging pad (x 36..88, z 199..225; clearance ≥ ~10 m from course footprint): 2 kiosks with lit windows/doors/roof units, 3 terminal tractors, 2 skeletal chassis, 2 pipe racks, 5 pallet/crate groups, 2 floodlight masts with grouped additive ground pools/glows.
  - Grid-side staging: tractor + skeletal chassis parked in the existing empty yard cross-lane (skipped columns), plus kiosk, floodlight mast and pallets on the pad outside the container rows (kiosk min clearance ~4.5 m beyond bank).
  - Props use `groundAt` pad top `-0.005` or quay top `-0.06`; wheels/crates sit on those surfaces.
- Far warehouse silhouettes: grounded wharf plinths to below water, roof monitors, two string courses, pilasters, two rows of warm/dim window strips and dark loading bays with canopies/door lights, batched into instanced meshes.
- Existing road, gantries, signs, chevrons, puddles, water, cars, cranes, ship and lighthouse untouched.

## Captures (`node tests/harbor-evidence.mjs evidence/r2`)
Production preview + installed Chrome, 1920×1080, real keyboard input only; no sim/debug mutation.

| Path | Phase / track s / speed | mean / std / colors | SHA-256 |
| --- | --- | --- | --- |
| `evidence/r2/harbor-grid-1920x1080.png` | grid, s=773.9, 0.0 m/s | 59.1 / 53.7 / 619 | `61bd43b1524dd0a212daf99b6a28f8375a61025c6709d599dffa741325735ce2` |
| `evidence/r2/harbor-underway-1920x1080.png` | racing, s=30.5, 17.5 m/s | 56.9 / 50.0 / 577 | `bc68355196f6ce599b29671ccad596aba7dad3fd03a5904206fb914ef222af6d` |
| `evidence/r2/harbor-bend-1920x1080.png` | racing, s=166.5, 22.6 m/s (Drift Bend) | 70.8 / 54.4 / 462 | `dd583c8687bd3432048663653efaec63ddf9fe8a35566795f853b369dcdc669e` |

All three verified 1920×1080 by `sips`. R1 `evidence/after` checksums still match `harbor-review-r1.md` (grid `c3d3eaca…`, underway `604d1a46…`, bend `767f8c8f…`). A stale workspace `vite preview` (PID 31235, port 4173) blocked Vite's project preview lock; it was terminated before the evidence run.

## Narrow before/after assessment (R1 `evidence/after` → R2 `evidence/r2`)
- **Grid / underway:** yard container stacks (grid left) and ship deck stacks (grid/underway right) now read as ribbed containers with edge frames instead of flat colored boxes. Grid-side service props sit in the yard cross-lane/pad; they are small/partially occluded by foreground containers/rival at the grid and underway angles. Road, grid markings and start/finish gantry remain clear. Metrics are close to R1 after (grid 59.5/53.8/616; underway 57.5/50.3/550 per R1 review).
- **Bend:** the previously bare right-side apron now carries a readable cluster of parked yard tractors, skeletal chassis, kiosks with warm windows, pipe racks, pallets and two floodlight masts/pools; far flat silhouettes now have grounded plinths, roof monitors, pilasters and layered warm window/loading bays. `SLINGSHOT EXIT` gantry, sign, road, rails, chevrons and left-side infield/lighthouse are unobstructed; props do not float in the checked captures.
- **Still limited:** low-poly/stylized geometry (not photographic quality); props are mid-distance/small in the bend, the foreground apron remains broad, and no frame-interval measurement was taken (unmeasured).

## Final checks (all run from `/Users/markrogers/code/breakwater`)
- `npm test` → **18 pass, 0 fail** (exit 0).
- `npm run typecheck` → **exit 0**.
- Explicit strict renderer `tsc --noEmit --strict ... src/main.ts src/view/{cars,textures,track,world}.ts` → **exit 0**.
- `npm run build` → **exit 0** (`dist/assets/index-B2JMrtHR.js` 927.53 kB, Vite chunk-size advisory only).
- `node tests/harbor-smoke.mjs` → **HARBOR SMOKE PASS** (all 12 PASS lines: native `webgpu / WebGPUBackend`, start/finish copy, nonblank grid mean 59.9/std 55.1/644 colors, ArrowUp speed 6.0 m/s moved 3.4 m, ArrowRight steer −1.00 dyaw −0.288, changing render mean 60.7/std 53.7, Esc pause/resume, R reset, WASD, Space handbrake 6.3→3.1 m/s, blur auto-pause/Esc resume, no page/console errors; exit 0).
- `node tests/harbor-evidence.mjs evidence/r2` → **HARBOR EVIDENCE PASS** (exit 0; captures above).
