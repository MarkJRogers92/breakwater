# R24-final — rear-glass glint + cockpit depth, warm bend-apex glints

Final verified checkpoint for R24, on top of `evidence/r23-final`.

## Changes
- Rear-glass reflection (`src/view/textures.ts makeGlassReflectionTexture`):
  - Brighter cool top gradient, a new top-rim highlight (top 14 % linear gradient),
    a crisp blue-white diagonal specular glint (~50 % diagonal streak) and a soft warm secondary sheen.
  - Still no painted gantry rectangles/hard edges.
- Car interior (`src/view/cars.ts`):
  - `heroGlassReflection` opacity 0.45 → 0.36 so seats/headrests show through more.
  - `seat` 0x3a3742 → 0x4a4554; `cockpit` 0x1d2129 → 0x242934 to keep silhouettes legible through tint.
  - `heroGlass` stays opacity 0.84, color 0x1b2f41, env 2.6.
- Puddle texture (`src/view/textures.ts makePuddleTexture`):
  - Replaced broad cool ripple strokes with 15 narrow broken glint strokes clipped to puddle alpha
    (`source-atop`); 78 % warm `rgba(255,182..218,116..156, ..)`, rest cool.
- Bend-apex road glints (`src/view/track.ts addRoadGlints`):
  - Four narrow additive planes (0.72 m wide, lengths 2.1–2.9 m) using `makeWaterGlintTexture` at
    s=164/170/176/182, lateral −1.6/+0.8/−0.7/+1.9; opacity 0.42, renderOrder 3, y = roadY + 0.018.
  - Called after `addPuddles`.

## Final checks
- `node tests/harbor-car-geometry.mjs` → CAR GEOMETRY PASS.
- strict renderer `tsc` → STRICT_OK.
- `npm run typecheck` → TYPECHECK_OK.
- `npm test` → 19/19 passed, 0 failed.
- `node tests/harbor-smoke.mjs` → HARBOR SMOKE PASS.
- `node tests/harbor-evidence.mjs evidence/r24-final --wheels` → HARBOR EVIDENCE PASS; both locks at
  +0.550/−0.550 rad.

| Image | SHA-256 |
|---|---|
| grid | `82ed27e608e0bbd966cdea983675d200ea868ae788fdea4af2e108826cf83d2c` |
| hero crop | `3061fb86b4a9d37c23d164c1bb80614743a54b39d2b220b9ae4f766dfb460433` |
| underway | `9ef00769312333df16a6482b1b12c1507bc4e77ea745e5982a133a6952f8a75f` |
| bend | `e1b504637008e4cc2d45ebfb1ede4b00237c8df482db1b3e3cac3bd2489b2b1f` |
| left straight | `cf1c90cc54b8951bb7f79f662e4e1beba895e7c863cc66c9c3d106e866e8f364` |
| left lock | `a8a57f9dbaa3480105e1bc1092da3504b61175f25ec5d3824f953921cdb61e9a` |
| right straight | `7cf77a74290af0312b9f64e118a66e47427c8929c9f93b7f31293f6dc75e536b` |
| right lock | `cc7fb16228f44b1cae1b7271e5fc2f6b5d164f9c9372038250cbbfc6f7be1e34` |

Intermediate captures: `evidence/r24` (glass/puddle texture only, no road glints), `evidence/r24b`
(glints added, no locks) — not accepted.

## Independent reviews
- `r24-glass-glint` (Claude Sonnet pro vision, `ses_d73b136beffeaCx032FMsy2K7m`): all six PNGs seen. Rear
  glass now reads as reflective glass (visible rim, diagonal glint, warm low sheen) instead of a flat
  smoky gradient — clear improvement. Hero crop glint slightly strong/hard-edged (cut ~20–25% and
  soften); in underway at 60 px it works well. Seats/interior only marginally clearer; far-side scenery
  does not dominate. No hero artifacts. Rival teal rear glass lacks the hero glint (consistency gap,
  likely distance/angle). Right-lock frame had a white rectangle at far left that is probably rival
  content. Top cue: interior too dark/low contrast; lighter headrests or rim light, or rougher glass.
- `r24-warm-glints` (GPT Sol pro vision, `ses_d73b13689ffeHtcMNp2D09JMJs`): all five PNGs seen. R24 is a
  modest improvement; amber streak lower-right in bend reads as asphalt reflection, not a floating decal;
  doesn't compete with edge lines/chevrons; no readability/HUD regression. Top cue: amber streak slightly
  too evenly spaced (tiny ladder on close inspection) — leave a larger middle gap for two uneven clusters.

Leading to R25 refinements: glass glint peak −25 % with wider falloff, seat 0x5a5465 / cockpit 0x2d3340,
bend glints regrouped to s=162/167 and 181/185 (uneven clusters, wider gap) at opacity 0.38.
