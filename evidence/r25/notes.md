# R25 — R24 review refinements (softer glass glint, clearer interior, uneven bend glints)

Final checkpoint on top of `evidence/r24-final`; implements the two R24 independent review cues.

## Changes
- Rear-glass reflection (`src/view/textures.ts makeGlassReflectionTexture`):
  - Diagonal glint peak reduced ~25 % (0.42→0.32, supporting stops 0.30→0.20 / 0.05→0.04) and edges
    widened (higher ramp begins at 0.465 and tail at 0.55).
- Interior (`src/view/cars.ts`):
  - `seat` 0x4a4554→0x5a5465; `cockpit` 0x242934→0x2d3340, so seats/headrests/dash show through the
    0.84-opacity glass with slightly better contrast.
- Bend glints (`src/view/track.ts addRoadGlints`):
  - Regrouped from evenly spaced s=164/170/176/182 to two uneven clusters s=162/167 and s=181/185
    (lat −1.6/+0.8 and +1.9/−0.7; lengths 1.9/1.6/2.3/1.5 m), opacity 0.42→0.38.

## Checks (after final edits)
- `node tests/harbor-car-geometry.mjs` → CAR GEOMETRY PASS.
- strict renderer `tsc` → STRICT_OK; `npm run typecheck` → TYPECHECK_OK; `npm test` → 19/19.
- `node tests/harbor-smoke.mjs` → HARBOR SMOKE PASS.
- `node tests/harbor-evidence.mjs evidence/r25 --wheels` → HARBOR EVIDENCE PASS; locks +0.542/−0.544 rad
  (captured immediately at lock; threshold >0.54). 7×1080p + crop.

| Image | SHA-256 |
|---|---|
| grid | `e0ea1fe09f84e5805be362720d7bc963f14f25fd0a9bdada0570d24766c13789` |
| hero crop | `9c2650c9b4eb5e8244b9ea7df7377d237b2966c6f1c283bebe94ff8431cfceb6` |
| underway | `c2e4e798107b6c47927293b6481778cc699a7f4a1178fb428a0984991d0dd9b0` |
| bend | `539e0cc89c4a5d56c8344c425773178301dac0f87153b9d40da87ce9ea450e9f` |
| left straight | `17ed883def9b98a7f481df3181c03addc41d9f48c1b59174f70fc5997ec9437a` |
| left lock | `aca03536361625836eb97e7a4cff5d3d91babede94aab3997046f80daa2dd779` |
| right straight | `547671d2ec30500b0fc9d91f93cafb9d85fc765c021bb3d17c5d9e349ff7a3a6` |
| right lock | `af19b6817f331ff7c8980839fbce45bb238e5a6215a4f6d5cc9a0cbd8a13007d` |

## Independent review
`r25-finish-check` (Claude Sonnet pro vision, `ses_d73af45f4ffem1zw1m244vTksw`): all six PNGs seen.
Caveat: only the grid hero crop is a true like-for-like frame; right-lock and bend pairs differ in race
time/camera state, so their backdrop differs.
- Rear glint (hero crop): R25 streak visibly dimmer/softer with feathered edges; glass reads more like
  glass and the dark interior shows through; no seam/banding/hard edge; body/tail-lights/stripe unchanged.
- Interior (right-lock): headrest/seat shapes slightly more distinct with a faint lighter edge and a
  dash hood line; real but modest gain (some backdrop lighting difference confounds). Behind view still
  mostly hidden by glare/dark glass.
- Amber bend glints: R25 looks like smeared uneven clusters, fainter and softer, less ladder-like;
  cannot confirm the two-cluster gap because car/camera positions differ.
- No new artifacts from the changes. Net: modest improvement over R24, no regression; rear glint fix
  clear and good. Suggested a fixed-seed/paused frame to confirm interior/gap in future.
