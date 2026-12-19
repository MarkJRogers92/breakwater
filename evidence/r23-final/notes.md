# R23-final — calmer wet-road sheen, finer glass tint, cockpit/reflection polish

Final verified checkpoint for the R22–R23 visual pass. R21 is the baseline; R22 captured the first
translucent-glass + hazed-ridge + dielectric-puddle pass. R23 refined glass/reflection and tracked the
electric-blue road hotspot down to the wet asphalt + cool fill, not the puddle decals.

## Final changes
- Cars (`src/view/cars.ts`):
  - `heroGlass`: tinted transparent glazing, color `0x1b2f41`, opacity `0.84`, roughness `0.055`,
    clearcoat 1, clearcoatRoughness 0.025, envMapIntensity 2.6, front-side only, depthWrite false.
  - Cockpit meshes (all cars, shared): dash, front seat backs, seat bases, headrests, rear bench,
    steering wheel. Materials `cockpit 0x1d2129` and `seat 0x3a3742`. `HERO_COCKPIT` constants exported
    and checked against the glass wedge/roof.
  - `mirrorGlass` opaque material; reflection overlay opacity 0.45.
- Rear reflection texture (`src/view/textures.ts`): removed the hard painted gantry rectangles from
  `makeGlassReflectionTexture`; kept the soft horizon gradient and sheen streak. The lower-left
  rectangular light-band seam seen in R22 hero crop is gone.
- Wet road (final R23 values):
  - `makeAsphaltTextures` roughness: `r = 220 - wet * 100 + noise`, clamped 112–240 (was 218 − 182·wet,
    floor 36). This keeps the road micro-wet but stops it mirroring the blue fill as one broad hotspot.
  - `roadMat`: metalness 0.05, envMapIntensity 0.85 (was 1.15).
  - Puddles (`addPuddles`): dielectric `roughness 0.13, metalness 0.04, clearcoat 0.35,
    clearcoatRoughness 0.08, envMapIntensity 0.82, opacity 0.70`.
  - `coolRim`: `0x92a0c4` at `0.55` (was `0x7898e8` at `0.85`); warm `sun` raised `3.1 → 3.35` to keep
    dusk warmth/brightness after the cool fill reduction.
- Distant ridges: R22 warm/neutral haze colors (`far 0xa48a96/0xb3969e`, `mid 0x8f7887/0xa58b96`,
  `near 0x776777/0x977f8b`), with R21's varied ridgelines.
- Verification (`tests/harbor-evidence.mjs`): steering locks are read and captured immediately at
  ±0.550 rad (`polling: 50`), no post-lock delay window.

## Diagnostic history (kept, not accepted)
- `evidence/r22-test`: intermediate capture failed right lock; superseded by `evidence/r22`.
- `evidence/r23`, `r23b`, `r23c`, `r23d`, `r23e`, `r23f`: tuning checkpoints; `r23-nopuddle` proved the
  blue hotspot persisted without puddle decals (so it was road/cool-fill, not puddle material).
- `evidence/r22` is accepted as the R22 checkpoint (opacity 0.76; before R23 refinements).

## Final checks (after all edits)
- `node tests/harbor-car-geometry.mjs` → CAR GEOMETRY PASS (including wheel-steer envelope and cockpit
  containment).
- strict renderer `tsc` → STRICT_OK; `npm run typecheck` → TYPECHECK_OK; `npm test` → 19/19 pass.
- `node tests/harbor-smoke.mjs` → HARBOR SMOKE PASS.
- `node tests/harbor-evidence.mjs evidence/r23-final --wheels` → HARBOR EVIDENCE PASS; both locks
  +0.550/−0.550 rad; 7×1920×1080 + 600×480 crop.

| Image | SHA-256 |
|---|---|
| grid | `f4fe8fab6c9d38634e210146e089fa3b182d56e884f1f6b0885ef9bbbf8401be` |
| hero crop | `907014572fc5d742c460bc100322e18a5748da8e0400e709bda41563e4ad1c76` |
| underway | `c09fd0472c3c79b8e081e7854ce47c80d3ef328164347ff544880091eeb4fec6` |
| bend | `078189c218801460e3de37e960bd9acf3b8fa4cce96789d7908bd963650084ff` |
| left straight | `04e3fd133f649daf479a6ce3ae9ea2adf9a17712eacb47a120c20e8a814c65a5` |
| left lock | `e3e6e2614eaf77f6aee56c74799683b9280841a08516e4b6dd42fbb70b83d7b5` |
| right straight | `c9c18974d0ddbee66f068b0830b86deb6c311d329c14baee1d4c389056bec438` |
| right lock | `c08848caad4768f1225aa365cf0330befc1947f69ecf46e46b843713b7039ac2` |

## Independent reviews
- R22 haze (`r22-haze-ridges`, GPT Sol pro vision, `ses_d73bd18d5ffekVHW9rPFLBsWux`): hazy mountains
  read well; horizon sits naturally; no cloud/HUD/road-readability regression; blue road hotspot was
  the top remaining cue, suggested halving its peak.
- R22 glass (`r22-glass-interior`, GPT Sol pro vision after Claude sign-in failure,
  `ses_d73bc8299ffe0iZ4JW56x0fKGX`): cockpit reads as a cabin, no poke-through/floating; far-side
  scenery too visible and lower-left reflection seam flagged. Both were addressed in R23.
- R23 glass (`r23-glass-seam`, Claude Sonnet pro vision, `ses_d73b5c7efffefRU49X5ys27ZSk`): all six PNGs
  seen. The rectangular rear-glass seam is gone; reflection is now a soft brown-grey gradient. R23
  glass is darker and more opaque; near seat/headrest/B-pillar/wheel remain readable, far-side containers
  still partly visible (recession partial). No new glass artifacts; rival #12 reads well. Biggest
  remaining car cue: rear glass reads as a flat smoky brown gradient with faint interior; wants clearer
  interior detail or a crisper window-edge highlight.
- R23 road (`r23-road-final`, GPT Sol pro vision, `ses_d73b5c7d7ffe8DWduqauOTJfd9`): all six PNGs seen.
  Net verdict: keep R23. Electric-blue hotspot substantially reduced in grid and bend; the road is
  darker where glare was removed but the scene reads warmer, not underexposed. HUD, checker, lane
  lines, ridges/haze and chevrons remain legible. Top remaining cue: add a few narrow broken puddle
  glints that catch warm dock lamps near the bend apex.
- Frame timing, adapter identity and motion artifacts remain unverified.
