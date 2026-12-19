# R21 — recessed wheel wells and ridgeline relief

The starting point was the deferred GPT Sol wheel proposal in R20. GPT-6.3 Astra integrated and tuned
the visual changes in place. No changes to simulation, controls, dependencies or ordinary camera framing.

- `cars.ts`: the same car-space mask cuts the visible hull and shadow pass, not the separate trim.
  A painted return meets a dark liner at each wheel. Four lips and four liners are shared in two meshes
  per car. Radius/width stay 0.35/0.27 m; visual half-tracks are now 0.68/0.72 m. Shortened the skirts,
  moved the contact shadows, and separated the rim hoop, thinner rounded spokes, hub and brake face.
  The CPU hull is not cut for raycasts.
- The low side reference exposed a stripe of paint through the door number. Shorter vertical decal
  segments and a 6 mm offset keep the number above the crease. The first flare sweep in `r21-fit` was
  too wide from behind; the final bead follows wheel track and fades into the rocker.
- `world.ts`: reduced distortion of broad landforms and removed clamping that flattened peaks. Independent
  smaller ridges break the long silhouette without changing the sky, fog or city layout.
- `src/main.ts` and `tests/harbor-evidence.mjs`: `--wheels` uses verification-only side cameras and real
  keys. The foot brake reverses at rest, so use Space after launch to hold the car. The first camera was
  behind the right barrier; `r21-reference` uses the same unobstructed camera as `r21`. The earlier
  `r21-before` (failed lock) and `r21-baseline` (occluded) are diagnostics, not accepted comparisons.

## Verification

- `node tests/harbor-car-geometry.mjs`: observed failures for the door-crease gap, missing well generator
  and excessive flare width before fixing each. Final PASS, including all lip/barrel triangles against the
  wheel sweep, liner backing through ±0.6 rad and all previous body checks.
- Strict renderer `tsc` including main, cars, textures, world and track: PASS. `npm run typecheck`: PASS.
  `npm test`: 19 passed, 0 failed. `node tests/harbor-smoke.mjs`: active native WebGPU, keyboard controls,
  pause, reset and handbrake PASS, no console/page errors.
- `node tests/harbor-evidence.mjs evidence/r21 --wheels`: PASS. Straight at 0 m/s; lock +0.550/−0.550 rad.
  Seven 1920×1080 PNGs plus the 600×480 crop verified. Moving views use the same script, not the same tick.

| Image | SHA-256 |
|---|---|
| grid | `2014601d6b90d3b0275224afbcce0e831ec0cbc3f01565b41d948a612bc6107f` |
| crop | `0d6b1e93cf6532ed0910133700a5aa87c0404eecd602621cb09f73c77b68e3eb` |
| underway | `cb76dae29b15970f37fe7a21e7a1b54afd9d30a95b17a6e55ec65a2a01e93784` |
| bend | `d873123e4568222513231c42e3c4aa9188decebeac2ce6a6ad8dcb8374948dae` |
| left straight | `6c5dd2d93220cc0c7feb309070aa26e25d5915b4145094b75eb3620ff276e08e` |
| left lock | `a62477b40f1868305e8bc5e0f3a839400bcfdb3806e0908ca8eb2fe63cd5ef1a` |
| right straight | `7d2e49d6227ee30f7dc53c295807cb418db4510646aceaadbfd9682eb52c5ee9` |
| right lock | `7860c0d7e04422c11a7218c32a6f8671b2d6f8ce29cea9a43cd073907abe1a9f` |

## Image reviews

- R20 vs R19, GPT Luna: quieter clouds, better city depth, uniform ridge remained the weakest cue.
- R21 chase comparison, GPT Sol: painted fenders cover the wheel bulges, planted stance, no obvious
  clipping on the teal rival. HUD and road remain legible. More believable ridges, though the purple
  layers still read as cutouts. No clear regression in six stills. Motion artifacts and frame rate untested.
- R21 side comparison, GPT Luna (Claude sign-in unavailable): clearer multi-spoke rims and intact 07,
  tyres seated on the road, no obvious interference at either lock. The far wheel is partly hidden;
  flares still look slightly raised and the rocker looks blocky. No visual blocker in five stills.
- These were independent screenshot observations, not source sign-off. The existing workflow plan did
  not accept a new linked code-review task or formal assessment of screenshot observations.
