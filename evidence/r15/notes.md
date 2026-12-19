# R15 — hero rear underbody tucked, vanes removed, stalked mirrors

## Trigger
R14 review (`ses_d7dbaf421ffe0ONqkoaM4sOJGT`, Claude vision, crops): biggest cue the black bar hanging
under the rear bumper, read as a bolted-on plate. Also flagged red tabs by the roof; lead verified in
source these were door mirrors floating ~10 cm off the hero's door (`BoxGeometry` at x ±0.99, no stalk).

## Scope changed (`src/view/cars.ts`, hero only — rivals unchanged)
- Rear underbody: hero insert is now `RoundedBoxGeometry(1.3, 0.06, 0.3)` in `shared.black` at
  (0, 0.40, −1.97), tucked behind the valance lip (was a 1.05-wide fascia plate at y 0.355, z −2.105
  hanging below it). The three hero diffuser vanes are gone; rivals keep theirs.
- Tailpipes raised/tucked: (±0.36, 0.36, −2.09), bore at z −2.146 (were y 0.325, z −2.105/−2.161).
- Mirrors: hero uses a body-colour stalk strut from the door (foot at `heroDeckY(0.76, 0.5) − 0.01`,
  x ±0.74) to a `RoundedBoxGeometry(0.17, 0.085, 0.13, 2, 0.035)` housing at (±0.885, 0.99, 0.47), with a
  dark `heroGlass` face on the rearward side at z 0.402. The chrome face on the outer side is no longer
  used for the hero.

## Checks (after final edit)
- `node tests/harbor-car-geometry.mjs` → CAR GEOMETRY PASS.
- strict renderer `tsc` → TSC_OK; `npm run typecheck` → TYPECHECK_OK; `npm test` → 18 pass, 0 fail.
- `node tests/harbor-smoke.mjs` → HARBOR SMOKE PASS.
- `node tests/harbor-evidence.mjs evidence/r15` → HARBOR EVIDENCE PASS.
  - grid 1920×1080 sha256 `05fa1b8674c0b7df0f22f1f5d490892824f95963092ef81764225aa3ab84d4d9`
  - hero crop 600×480 sha256 `90a3830edd23c1ffa842a7eaf1d264f48704c6c3724047746aa8571aa9ff9fc6`
  - R14 crop `17ced661…` unchanged.

## Observed (lead, crop vs R14)
- No plate or fins under the bumper; only two dark pipe tips show beneath the valance.
- Mirror tabs no longer stick out beside the roof at this angle.
- Remaining: flat lamp strips, soft ducktail with a broad specular blob, uniform paint, stylized scene.

Vision check: `r15-underbody-mirrors` (GPT, `ses_d7db95fc0ffe3IBwI314Bwo9OE`).

## Review (`ses_d7db95fc0ffe3IBwI314Bwo9OE`, GPT vision — R14 crop vs R15 crop)
- Underbody now reads much more like shadow beneath the bumper; plate and fins gone. Tailpipes tucked up
  but only dark ends visible, not very legible.
- Mirrors still read as conspicuous rectangular tabs at the sides; stalks not clearly visible at this
  crop size (disagrees with the lead's read — treat mirrors as not yet fixed visually).
- No new gap or see-through artifact.
- Not photographic. Biggest remaining cue: overly smooth, glossy red bodywork with broad, hard-edged
  highlights (paint/material response).
