# R26-final — GT-R-inspired car restyle

Direction: model the procedural cars on the supplied blue GT-R-style multi-angle reference.
All changes in `src/view/cars.ts`; verification-only front camera added to `src/main.ts` and
`tests/harbor-evidence.mjs` (`view=front` / `--front`).

## Changes
- Hero team 0: metallic blue `0x1e62a8` with silver-white accent (was orange-red `0xe64a22`); number 07 kept.
- Front: wide black grille in a dark rounded surround, paired corner intakes, slim angled hood/fender
  headlamp strips with dark housings (the first pass's forward headlight boxes read as floating bars and
  were replaced).
- Rear: four round tail lamps (two per side) — dark backing disc, glowing red torus ring and core; removed
  the old single rectangular lenses/housings.
- Exhausts: quad recessed dark pipes (two per side) in the valance instead of one per side.
- Paint nodes: dark hood vent slits (two per side) and three slanted side-gill slits behind the front arch.
- Wheels: gunmetal rims `0x747c89` (were bright silver `0xcfd3d6`).
- Verification: `?verify=1&view=front` 3/4 front camera; `harbor-evidence.mjs --front` captures
  `harbor-front-1920x1080.png`. `--wheels` also captures it.

## Checks (after final R26 edits)
- Geometry PASS, strict renderer `tsc` PASS, `npm run typecheck` PASS, `npm test` 19/19, native WebGPU smoke
  PASS, evidence `evidence/r26-final --front --wheels` PASS. Locks +0.550/−0.550 rad.
- Captures are in `evidence/r26-final`; R27 notes list hashes for the final polished set.

## Review (`r26-gtstyle`, Claude Sonnet pro vision, `ses_d73a403d2ffeVa7cHDxsPEelz1`)
- All five PNGs seen. Net: modest improvement, not a clear GT-R read.
- Wins: four round tail lamps are the strongest GT-R cue and sit flush; quad exhausts plausible; hood vents
  and headlamp strips read as intended; blue hero stays distinct; no obvious clipping/floating.
- Concerns: body silhouette/greenhouse still reads as a vintage rally coupe (flared fenders, exposed
  pillared greenhouse); blue reads dark navy at dusk; grille is a black rectangle on a rounded retro nose;
  slim headlamp strips blow out to pure white; corner intakes hard to see.
- Leading to R27: brighter hero blue, softer/wider headlamp lens with lower emissive.
