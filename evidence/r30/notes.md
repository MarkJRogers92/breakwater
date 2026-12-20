# R30 — coupe body, dusk harbor and wet-road pass

Compared with R29 (`bd22f0b`). The grid and crop are stationary matches; the driving frames use
the same route and gates, not identical rival positions or frame times.

- Reprofiled the shared loft from rocker to shoulder. Both ends now extend down to the trim,
  the rear bumper is continuous with the quarters, and the body meets the lower glass edges.
  Kept the wheel centres, tyre envelope, roof and cockpit. Enlarged the rims and rotors within
  the existing tyres, adding sidewall markings and drilled-disc textures.
- Integrated the front intakes, grille blades, headlamp housings and splitter. Added a dark rear
  lamp surround, staggered ring sizes, race-number plate, quad exhaust rims and a deck stripe
  that follows the ducktail. Subdued the glass highlight and added heated-window traces.
- The two broken red streaks reuse the road-following shadow geometry, not chassis roll. They
  brighten with the existing brake input. This is a textured approximation, not ray tracing.
- Shared one weathered steel texture across ship and yard cargo, with separate UV areas for doors
  and side ribs. Removed the sparse rib boxes. Added chipped hazard bands and joints on barriers,
  including continuous longitudinal UVs through the start line. Adjusted the wet surface roughness,
  dusk gradient, cloud lighting and skyline windows. No new assets or dependencies.

## Verification

- `node tests/harbor-car-geometry.mjs` passed: 508 hull vertices, 1,012 triangles, 41 mm crown;
  includes glass seating, bumper reach, wheel clearance, mirrored decals, roof and ducktail.
  The new shoulder check failed before the reshape.
- `node tests/harbor-port-geometry.mjs` passed for both cargo sizes and both barriers.
  The original last barrier segment interpolated back across the whole tape pattern.
- Strict renderer TypeScript and `npm run typecheck` passed. `npm test`: 19 passed, 0 failed.
- `node tests/harbor-smoke.mjs` passed in Chrome on native WebGPU, including real keyboard
  input, steering, pause/resume, handbrake, checkpoint reset and focus loss. No page/console errors.
- `node tests/harbor-evidence.mjs evidence/r30 --front --wheels` passed: eight 1920×1080 PNGs
  plus one 600×480 crop, steering locks +0.550/−0.550 rad. Underway s=30.2 m; bend s=166.5 m.
  `shasum -a 256 -c evidence/r30/SHA256SUMS` verified all nine from the project root.
- `node tests/harbor-tail.mjs evidence/r30` passed: left/centre/right red contrast 29.05/10.96/20.41.
  R29 failed at 8.70/10.23/11.75. The first study also failed because the reflection peaked too
  far behind the bumper. The final texture starts under the tips and fades into the lane.
- Frame pacing spot check: production preview, headless installed Chrome, native WebGPU,
  1920×1080 drawing buffer, held ArrowUp on the straight. After reaching 4 m/s, 241 consecutive
  `requestAnimationFrame` intervals over 4,016.5 ms averaged 60.0 Hz (median 16.7 ms, p95 16.8 ms).
  The race advanced 484 steps to 19.97 m/s. This measures browser callbacks, not GPU completion
  or presented frames, and is not a full-lap benchmark.

## Independent visual observations

- Claude Sonnet (`r30-fit`, six images) saw a cleaner continuous rear quarter, seated plate,
  better wheel fit and no blocking issue. It flagged a bright vertical line in the left lock
  glass and a prominent splitter. The line follows the thin B-pillar. The central chase
  frame shows the roof and trunk stripe aligned; both masks use the car centreline.
  The dark lower rear piece is the exhaust surround; the two front recesses are intakes.
- GPT‑6.2 Sol (`r30-quay`, five images) found the course easier to follow through the apex,
  better port depth and clear primary signs. The ship hull is still plain, the apron sparse,
  and the secondary sign text small at distance. The paired reflections remain stylized.
- These are still-image observations, not a formal code review or a motion-flicker test.
