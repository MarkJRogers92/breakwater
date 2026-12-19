# R17 — background/horizon overhaul, rivals on the lofted body, barrier contact AO

User asked (mid-round) to significantly improve the background/horizon, with multiple agents.
Write workers remain blocked by the closed workflow plan, so two read-only agents produced exact patches
in parallel and the lead integrated them:
- `r17-sky` — GPT Sol 6.2 pro (`ses_d785f558cffeGbtbbGwE13C9hv`): sky panorama, sun alignment, fog.
- `r17-horizon-geo` — Claude Sonnet pro (`ses_d785f094fffeF5E4FSIhEF5uAz`): ridgelines, far city, cranes, water.
- Lead (Claude Opus): rivals on lofted body, decals/skirts/splitter fit, barrier AO, integration, checks.

## Changes
### Sky (`src/view/textures.ts`, `src/view/world.ts setupAtmosphere`)
- `makeSkyTexture(sunDirection)`: 1536×768 per-pixel panorama in Three's `equirectUV` convention —
  directional dusk gradient (warm toward the sun azimuth, cooler opposite), horizon haze band, forward
  Mie-like glow + halo + disc (sun 4.5° up at the DirectionalLight azimuth), two perspective-projected
  fbm cloud decks (altostratus + stratocumulus, warm-lit toward the sun, detail dropped where unresolved),
  dither; no wrap seam. Old painted gradient/oval clouds removed.
- One texture now drives both PMREM env and the dome; dome samples `texture(sky, equirectUV(normalize(
  positionWorld − cameraPosition)))` so the visible sun matches the light and reflections (pre-R17 the
  painted sun sat at a different azimuth and PMREM read longitude mirrored vs the sphere UVs).
- Fog `0x897684` → `0x8c7b86` (density 0.0025 unchanged).
### Far geometry (`src/view/world.ts buildPort`)
- 15 hemisphere hill domes + 12 stub crane boxes removed.
- 3 layered fbm+ridged ridgeline bands on an arc around (−60, 60) at r 700/612/525 (one vertex-coloured
  unlit mesh incl. a far-shore land strip + seawall at r 446–530).
- Far city: instanced bodies in the existing `farPanels` batch; one HDR emissive `cityLights` instanced
  batch for windows, street lamps and red aviation lights (built after the cranes so their lights count).
- 6 tall towers, 3 chimneys, 3 lattice truss cranes (one merged mesh).
- Water plane 900 → 4800 m (normal repeat 24 → 128, same wave scale). Camera far plane is 1600 m; fully
  fogged at that range so no hard edge expected.
### Cars (`src/view/cars.ts`)
- All cars now use the lofted body/roof/ducktail/paint/mirrors (`const hero = true`; `withBeam` still marks
  the player's headlight pool).
- New `heroSideX(y, z)` and `heroSideDecalGeometry()`: door roundels wrap the curved door 4 mm off the
  paint (flat 0.6 m plane at x ±0.873 floated ~10 cm off the lofted side).
- Lofted cars: splitter 1.36 × 0.34 at z 1.98 (was 1.76 wide, 17 cm proud of the nose); skirts at x ±0.735,
  1.8 m long at z −0.04 so they run between the wheels (old skirts passed through the tyres).
### Track (`src/view/track.ts`)
- Barrier contact AO: transparent black strip from 0.85 m inside to the barrier foot, opacity
  `uv.x^2.2 · 0.5` (TSL), under the edge line.
### Tests (`tests/harbor-car-geometry.mjs`)
- `heroSideX` matches hull side verts (max err < 2 mm); roundels on both sides sit 2–8 mm off the paint,
  on their own side, facing outward.

## Checks (combined tree, after final edit)
- `node tests/harbor-car-geometry.mjs` → CAR GEOMETRY PASS.
- strict renderer `tsc` → TSC_OK; `npm run typecheck` → TYPECHECK_OK; `npm test` → 19/19 pass.
- `node tests/harbor-smoke.mjs` → HARBOR SMOKE PASS.
- `node tests/harbor-evidence.mjs evidence/r17` → HARBOR EVIDENCE PASS.
  - grid `c241cd449644250843e80042a277bd5d56245ca8d246d6c45995ddeb386f301e`
  - hero crop `520d3ba527e43fe59674fb685394f997ba6d2175d1637e5015e6ec3bbe38eaaf`
  - underway `4a53c84e9c1acc6d501a1a589736e15e4bb8701a11dcaf50eabbd265d3e4368f`
  - bend `055a88798b7545ae1b04e1fadfdafab8f9ffe1080770de385be678497d6ddf05`
- Intermediate checkpoints (each HARBOR SMOKE + EVIDENCE PASS): `evidence/r17-cars/` (rivals only),
  `evidence/r17-sky/` (cars + sky, before far geometry).

## Lead observations
- Horizon transformed: cloud deck, lit skyline with aviation lights, layered ridges, water to the horizon.
- Possible regressions to confirm: the sun and its warm glow left the straight/bend views (now at the
  real light azimuth); frames darker (bend mean 72.6 → 57.4); clouds may read stormy/overcast; regular
  window grids; pale ridge saw-tooth jag.

## Reviews
- `r17-sky-look` (GPT vision, `ses_d78568a51ffeQML7OFs2fNyEH6`): clear improvement in sky depth over R16;
  no seam, tiling or pole artifact. But clouds' dark high-contrast patches look smeared/blotchy
  (esp. bend), scene reads darker/overcast late twilight, warm horizon glow lost. Priorities: lower cloud
  contrast/opacity, warm + brighten the low horizon, optionally stronger off-camera halo.
- `r17-far-shore` (Claude vision, `ses_d7856752affe7zcntETbXvo8Oj`): far geometry clearly better than R16,
  cranes legible, no floating/intersecting geometry; sky called the most photographic part. Problems:
  saw-tooth ridge tops with regular period (bend); towers too tall for distance; window grids too
  regular/bright/uniform; towers lack aerial perspective vs ridges; possible lit band at the water edge
  (unconfirmed).
- `r17-rivals` (GPT Sol pro vision, `ses_d785660f3ffe720I4t8LdI6LPr`): teal #12 now reads as a real coupe,
  roundel as a decal, mirror attached; teal/cream paints plausible; barrier AO grounds the wall (a bit
  uniformly black near-left in the bend). No new break vs R16. Biggest car cue: tyres stick out past the
  body (RC-shell stance); raised roof-edge trim conspicuous; black tabs at the nose look stuck on.
