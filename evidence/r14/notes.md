# R14 — integrated hero ducktail replaces the posted wing; pillars planted on the shoulder

## Trigger
R13 review (`ses_d7dbf4972ffeH22nUgp252LipD`, GPT vision, crops): roof now crowned and clean; biggest
remaining cue in the crop was the oversized, sharply geometric rear wing and its blocky supports.

## Scope changed (`src/view/cars.ts`, hero only — rivals keep their posted wings)
- Hull keys/section/width law hoisted into `HERO_TOP_KEYS`, `HERO_BOTTOM_KEYS`, `HERO_SECTION`,
  `heroHalfWidth()`, `heroShoulderTuck()`; `heroHullGeometry()` output unchanged (486 v / 968 tris).
- New exported `heroDeckY(x, z)`: height of the lofted hull's top surface, same section as the loft.
- New exported `heroDucktailGeometry()` (`DUCKTAIL_SPAN` 0.64, `DUCKTAIL_LIFT` 0.085): 8 rows on hull
  stations z −1.62…−2.03 × 25 columns; skin rides 5 mm over the deck and kicks up `lift·t^1.7`, fading
  to flush at |x| 0.40…0.64; closed trailing face; vertex shade darkens toward the lip and on the face.
- Hero no longer builds wing posts, endplates or `heroWingGeometry()` (removed); `Shared.heroWing` →
  `Shared.heroDucktail`.
- Hero A/B/C pillar feet now start at `heroDeckY(x, z) − 0.015` (were fixed 0.955–0.98 m, which left the
  C-pillar foot hovering ~8 cm above the shoulder once the wing no longer hid it).

## Tests (`tests/harbor-car-geometry.mjs`)
- R6 wing assertions replaced with ducktail assertions: never below the deck, lip kick 0.07–0.11 m,
  flush leading edge and ends (< 1 cm), inside the tail width, z/y bounds on the deck, top skin faces up,
  colour attribute.
- `heroDeckY` reproduces the hull's own top vertices (max err < 1e-4) and puts pillar feet on the
  shoulder (0.80–0.96 m).

## Checks (after final edit)
- `node tests/harbor-car-geometry.mjs` → CAR GEOMETRY PASS (ducktail 250 v, lift 0.090 m).
- strict renderer `tsc` → TSC_OK; `npm run typecheck` → TYPECHECK_OK; `npm test` → 18 pass, 0 fail.
- `node tests/harbor-smoke.mjs` → HARBOR SMOKE PASS.
- `node tests/harbor-evidence.mjs evidence/r14` → HARBOR EVIDENCE PASS.
  - grid 1920×1080 sha256 `17e65de37bf028e20e06272b0d0e8e81ac3cbb736ed03f306a6a96edb9dc2ba1`
  - hero crop 600×480 sha256 `17ced661dfdac794067cc87c07c8c75d0f5a5efdf6bfbd7949a39b7fc6b1f490`
  - R13 crop `fc939bce…` unchanged.

## Observed (lead, crop vs R13)
- The tail now reads as a coupe trunk with a raised lip; no posts or slab above the deck.
- An intermediate R14 capture (same dir, overwritten) showed the C-pillar foot hovering above the
  shoulder; after planting the feet it flows into the shoulder.
## Review (`ses_d7dbaf421ffe0ONqkoaM4sOJGT`, Claude vision — R13 crop vs R14 crop)
- Wing slab/posts/endplates gone; rear reads as a closed tail. Ducktail reads grown from the body (no gap,
  seam, floating edge or z-fighting) but soft — more trunk bulge than crisp kick-up. Pillar feet planted.
- Broad plasticky specular blob on the trunk (~200–280, 250–270).
- Red tabs beside the roof (~195–215,130–145 and ~460–490,138–155): reviewer unsure. Lead checked source:
  they are the door mirrors — `BoxGeometry(0.2,0.095,0.16)` at x ±0.99 with no stalk, ~10 cm off the
  hero's ~0.79 m door. Real floating-part defect, pre-existing.
- Not photographic. Biggest cue: black bar hanging under the rear bumper (~145–360, 400–435), reading
  as a bolted-on plate; then the three flat unshaded tail-lamp strips.

- Remaining: rear bumper still a separate rounded bar under flat lamp bars; black diffuser fins look
  toy-like; uniform saturated paint; scene lighting/backdrop still stylized.
