# R20 — sky/city tuning on the R19 review numbers (wheel arches deferred)

Inputs: `r19-sky-city-look` (GPT Sol pro, `ses_d784c7a63ffeSjQuwyCUSpx6P8`) and `r19-cars-look`
(Claude Sonnet pro, `ses_d784c93e1ffeARUx4rJZxASqYA`). See `evidence/r19/notes.md`.

## Changes (lead)
- Sky (`textures.ts makeSkyTexture`):
  - Cloud edge ramp 0.085 → 0.13; body ramp starts at +0.06 and ends at +0.26.
  - Rim terms about −45 % (150/92/40 → 82/50/22), biased to low and sun-side cloud
    (`(0.35+0.65·warm)·(0.25+0.75·cloudWarmth)`).
  - Fine octaves −25 % (w2/w4/w8 0.25/0.13/0.07 → 0.19/0.10/0.05).
- Far shore (`world.ts`):
  - New `mixHex` helper. All city body boxes go through `cityBody()`, which blends 26–38 % toward the
    mauve haze `0x8a7286` (more at street level).
  - Roof crown shade 0.62 → 0.72; window brightness ×0.5–0.76 (was 0.6–0.92); tower crown strip
    `0xffe0b0` → `0xccb38d`.
  - Ridge colours pulled toward the low sky with about 25 % less layer contrast.
  - Land strip and seawall lightened (`0x2c2733/0x1d1a24` → `0x4d4250/0x3d3442`).

## Deferred: wheel arches
`r20-wheel-arches` (GPT Sol pro, `ses_d784b7e5bffeIA3IN8UbYdTbRH`) returned a full read-only proposal, not
yet applied. Its plan:
- `HERO_WHEEL_FIT` and `heroWheelArchGeometry()`: a swept painted flare plus a bottom-open dark liner,
  in car space and shared across cars.
- A hull-only TSL `maskNode`/`maskShadowNode` cut, radius 0.412, around each axle.
- Wheel centres moved 0.745/0.775 → 0.680/0.720.
- Shorter skirts.
- New geometry assertions covering the steering envelope through ±0.6 rad.

It is a render-path change: verify the opening and shadow in native WebGPU, plus a low side view of the
flare-to-rocker join. It needs its own capture and review, so it is the first item for R21.

## Checks (combined tree, after final edit)
- `node tests/harbor-car-geometry.mjs` → PASS; strict renderer `tsc` → TSC_OK; `npm run typecheck` → OK;
  `npm test` → 19/19; `node tests/harbor-smoke.mjs` → HARBOR SMOKE PASS;
  `node tests/harbor-evidence.mjs evidence/r20` → HARBOR EVIDENCE PASS.
  - grid `6cdfb46da1882d5a60b28fdc2786b17281828721207e9bc535f739354f2cccb0`
  - hero crop `88e854f02cb9b1465cd232ee76e38b351214b8ce5b1ed958971844f07b55deec`
  - underway `ee567249502551f4c56e72fdfea71daa063d5b66b9a3c7689db9a715eed92f4b`
  - bend `cb9cf1b81b385d757ce15e32bc96bff0d534081ed86be2b6825389f2a5a8f4bf`
- Intermediate checkpoint: `evidence/r20-sky/` (same source tree; HARBOR SMOKE + EVIDENCE PASS).

## Lead observations (r20-sky bend)
- Clouds now read as soft, wispy layers instead of marbled loops.
- The city sits back in the haze.
- The far ridge still reads as a broad, flat-topped layer.
- No independent review of R20 yet.
