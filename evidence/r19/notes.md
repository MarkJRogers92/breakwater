# R19 — car surfaces (stripes, seams, grime, lamps), sky structure, warm horizon, city depth, contact shadow

Inputs: R18 review (`ses_d7853d275ffeM5z5zqZltVRisS`): sky a flat lavender wash, horizon still grey,
city one grey band, weak contact shadow; cars the biggest non-photographic cue.
Two read-only agents proposed patches in parallel; the lead applied them and ran the checks:
- `r19-car-surface` — GPT Sol pro (`ses_d7852e4a7ffe8NYc7xgT5cIbLE`), `src/view/cars.ts`.
- `r19-sky-city` — Claude Sonnet pro (`ses_d7852bd1fffexHLa09qxiUIvOR`), `textures.ts` sky + shadow blob,
  `world.ts` fog/ridges/city.

## Changes
### Cars (`src/view/cars.ts`)
- `applyHeroPaintNodes(mat, accentHex)` on a cloned `shellMat`, used only by the car-space lofts (hull,
  roof, ducktail, valance). Struts, mirrors and the tail fascia keep the plain `bodyMat`, because their
  vertices are local-space.
  - Hood/roof stripes are painted in with fwidth-AA box masks. The box slabs were removed; the roof slab
    floated above the crown at its front edge.
  - Door, hood and trunk shut-lines: thin dark grooves, rougher and with less clearcoat.
  - Road grime: lower body behind each axle plus the rear valance (dark brown, rougher, less clearcoat).
  - `HERO_PAINT` roughness 0.38→0.34 and clearcoatRoughness 0.27→0.18 (sharper clean upper coat).
    Orange-peel term replaced by an anisotropic grain.
- Valance geometry pose baked into car space (`Shared.heroValance`, white vertex colours).
- Tail lamps: housing is now `shared.black` at z −2.177, scale 1.02×0.76×0.72, so it shows as a surround.
  Centre tail bar removed. Lens emissive 1.5→0.75 running and 5.5→3.0 braking.
- Strict-tsc fix: mask helper param typed `THREE.Node<"float">` (`ReturnType<typeof max>` picked vec4).
### Sky (`src/view/textures.ts makeSkyTexture`)
- Deck thresholds 0.47/0.53 → 0.52/0.55; opacity 0.46/0.64 → 0.58/0.74.
- Narrow edge ramp (0.085), lit rim (silver/warm lining) and a muted violet core.
- New `glowLow` salmon-orange band (elevation 0–0.22 rad, stronger toward the sun).
- Haze target grey (154,133,143) → warm (206,146,132); haze 0.32 → 0.26.
### Contact shadow (`makeShadowBlobTexture`)
- `stamp` gains `hold`/`mid` stops.
- Stamps: narrower halo, darker body core, sill strips at x ±0.93, and per tyre a soft skirt plus a tight
  opacity-1 contact patch.
### Far geometry (`src/view/world.ts`)
- Fog `0x8c7b86` → `0x9a8189`.
- Ridges, land strip, city bodies and city lights are unfogged and unlit, with hand-set aerial perspective.
  - Ridge top/foot colours 0x8a7090/0xa8868f, 0x6a5a7a/0x95788a, 0x544d6a/0x8a707c.
- City bodies get their own `cityBodies` batch (`fog:false`, `toneMapped:false`), with per-building value
  ×0.78–1.18, darker roof boxes and about 55 % setback crowns.
  - Separate `roofR` RNG, so the layout and window pattern are unchanged.
- Windows dimmed per window (×0.6–0.92). City light material is 1.0 unfogged (was 2.0 HDR, fogged).
- Towers: individual body colours, a warm crown strip, and 4 lit landmark signs.
- Chimneys and antenna masts moved to the city batch.

## Checks (combined tree, after final edit)
- `node tests/harbor-car-geometry.mjs` → PASS; strict renderer `tsc` → TSC_OK; `npm run typecheck` → OK;
  `npm test` → 19/19; `node tests/harbor-smoke.mjs` → HARBOR SMOKE PASS;
  `node tests/harbor-evidence.mjs evidence/r19` → HARBOR EVIDENCE PASS.
  - grid `74a04828cecb2be660f87be35cabbc33e1d94b6fabdfbaa9b81c5199ea834196`
  - hero crop `1b8d34725987bd7127a2d10b13cdc024e1a6549b59b8c5b430c0fc8c6a416e83`
  - underway `9d4f1aa98b5bb11b24b5b68e0f8c915d021785bd072039dd4cc5c367d7026f2a`
  - bend `ff0f1dbb9a72985c0b87308369f1416d1d671c68d73b846d8144f86d7fe1cee9`
- Frame mean luminance: bend 65.0 → 66.4; grid 59.2 → 58.8; underway 52.8 → 53.4.

## Lead observations
- Bend:
  - Defined cloud forms, but the upper sky reads somewhat marbled.
  - Salmon low horizon visible left of the lighthouse.
  - The city now separates as dark silhouettes against a brighter sky. The large right-hand tower may
    read close.
- Hero crop: painted white roof stripe, visible trunk shut-line, and lamp lenses framed by dark surrounds.

## Reviews
- `r19-cars-look` (Claude Sonnet pro vision, `ses_d784c93e1ffeARUx4rJZxASqYA`):
  - Resolved:
    - Painted stripes conform with clean edges and no stair-stepping (motion shimmer unverified).
    - Tail lamps read as lamp assemblies; the surrounds are slightly heavy.
  - Partly resolved:
    - Shut-lines: the trunk line and hood crease are plausible but faint, and door lines aren't visible.
    - Grime reads as an even duller band (like a different paint) rather than spray, and is hard to see on red.
    - Contact patches and sill strips anchor the car better; the red car in the bend still has a strong
      rear glow.
  - No regressions. Cars read less like toys but still somewhat.
  - Biggest cue: no real wheel arches. Fix: cut arches with a dark inner well and fit the tyre tops inside
    the arch lip.
- `r19-sky-city-look` (GPT Sol pro vision, `ses_d784c7a63ffeSjQuwyCUSpx6P8`): dusk colour more convincing,
  not photographic.
  - Clouds: the upper sky reads as lava-lamp marbling; the low streaks look real. Fix: rims −40–50 %, edge
    transition ×1.5, warm rims mainly on horizon-facing edges, fine warp −25 %.
  - City: near-black, razor-edged and pasted-on. Fix: blend 25–35 % toward the mauve haze (more at street
    level), crown/window contrast −20 %, bulky right tower possibly 15 % narrower.
  - Horizon: peach glow believable, keep it.
  - Ridges: the far ridge reads as a flat layer. Fix: move it toward the sky colour, layer contrast −25 %.
  - Shoreline: ruler-straight dark shoreline with a pale strip below it on the right (already present in
    R18). Soften it.
