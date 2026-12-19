# R18 — tuning pass on the R17 review findings (sky, ridges, city, tyre stance)

Inputs: R17 reviews `r17-sky-look` (GPT), `r17-far-shore` (Claude), `r17-rivals` (GPT pro) — see
`evidence/r17/notes.md`. Lead edits directly (write workers still blocked by the closed workflow plan).

## Changes
- Sky (`textures.ts makeSkyTexture`): cloud decks threshold 0.44/0.49 → 0.47/0.53 and opacity 0.59/0.87 →
  0.46/0.64; cloud base colour lighter (68,68,87 → 96,88,106) with a gentler dark core (body term
  −26 → −14) and a warm underside term away from the sun (`0.25 + 0.75·warm`); low-horizon terms raised
  (r 88+72w → 112+92w, g 72+43w → 84+56w, b 58−36w → 62−36w) and violet slightly lifted.
- Ridges (`world.ts addRidge`): domain warp (0.35·noise), 5 octaves (was 6) with 0.38 falloff above the
  2nd octave, ridged weight 0.42 → 0.30; scrub jag sparse/irregular (30 % of columns) and only on the
  nearest ridge (middle 2.5 → 0, near 3.5 → 1.6).
- City: emissive boost 3.2 → 2.0; per-building dominant tint (80 %), 22 % of floors dark, per-floor
  occupancy; window quads 1.7×1.2 → 1.5×1.1; lit fraction 0.25–0.65 → 0.18–0.48; downtown heights
  22–68 → 18–48 m; towers moved back (r 470–486 → 498–512), heights 78–118 → 50–72 m, hazier body
  colour 0x222b38 → 0x3a3d4f, tower lit fraction 0.5 → 0.32.
- Cars (`cars.ts`): lofted cars' wheel pivots x 0.835 → 0.745 front / 0.775 rear (outer tyre faces ≈0.88 /
  0.91 m, flush with the arch lips); shadow-blob tyre patches use 0.76.
- `world.ts`: unused ridge callback param renamed `_i` (strict tsc).

## Checks (combined tree, after final edit)
- `node tests/harbor-car-geometry.mjs` → PASS; strict renderer `tsc` → TSC_OK; `npm run typecheck` → OK;
  `npm test` → 19/19; `node tests/harbor-smoke.mjs` → HARBOR SMOKE PASS;
  `node tests/harbor-evidence.mjs evidence/r18` → HARBOR EVIDENCE PASS.
  - grid `e2686b6335eb3861edd5960fef2b85954339e45c7aa34ba4a9e8e92cdfc6dfe1`
  - hero crop `5d99994025981747ba388ba27bbd6d7e7bbe6c6288509a207ac6df2f8155446f`
  - underway `4b552ad53dd5e33f9c16a86a364d5cbe2b8fad29e9ce98f2119d26a41945cebc`
  - bend `367f9dcf1646f494d731aefdefcf7d39aa31153d6149a459a67d9ec54fbb04a3`
- Frame mean luminance: bend 57.4 (R17) → 65.0; grid 55.3 → 59.2; underway 53.3 → 52.8.

## Lead observations
- Bend: softer, lighter dusk cloud deck with warm-pink undersides; ridges read as smooth hazy hills;
  towers hazed and at a believable distance; window lighting sparser and irregular.
- Hero crop: tyres now sit under the body instead of standing proud.

Vision check: `r18-horizon-tune` (Claude).

## Review (`ses_d7853d275ffeM5z5zqZltVRisS`, Claude vision — R17 vs R18 bend/underway/crop)
- Clouds: partly resolved — blotchy dark smears gone, but sky lost structure; reads as a flat
  lavender-pink wash (regression to fix).
- Warm low horizon: partly — warmth lands on road/docks; horizon band still pale grey-lavender.
- Ridgelines: resolved (saw teeth → soft rounded ridges).
- Towers: resolved (lower, hazier skyline band).
- Windows: resolved, slight cost — city now reads as one flat grey band.
- Tyres: mostly resolved — inboard under the fender line, no visible arch clipping (fit unconfirmed at
  this size).
- Contact shadow: not clearly resolved — weak grounding, no obvious dark patch under the tyres.
- Not photographic. Biggest cue: the cars — smooth low-poly bodies, flat glossy plastic shading, flat
  white roof stripe, no grime/panel seams/real reflection detail; secondary: blue wet-road specular pools
  and box-and-grid buildings.
