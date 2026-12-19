# Harbor visual refinement — round 1

Before frames were copied from the previous production evidence run to `before/` and compared byte-for-byte before any scene edits or recapture.

| Capture | Before track position | Before speed | Before SHA-256 |
| --- | ---: | ---: | --- |
| `harbor-grid-1920x1080.png` | 773.9 m | 0.0 m/s | `ae92049e59b81875b17b9978a3ec43f37709a908f833c23a15f291d83d8c4243` |
| `harbor-underway-1920x1080.png` | 38.8 m | 17.9 m/s | `9934b001d8dc75d72ca1b6179cea9ae4951dda3c4a7a5db5f6e718729f75b763` |
| `harbor-bend-1920x1080.png` | 167.5 m | 22.0 m/s | `8e209351b80fc909f8c19eb76c38307eb0beb851ce013162bf1a69d59ad327f7` |

Baseline position and speed follow `PROGRESS.md`, receipt H3. The unchanged evidence script captures a stationary grid shot and two moving shots using real keyboard input and read-only state. The moving pairs match by capture window, not by simulation tick, steering, camera pose, or rival positions.

## After capture

`node tests/harbor-evidence.mjs` passed in Chrome with native WebGPU and no page errors. All six PNGs were confirmed at 1920×1080; the three before checksums still match. `npm test` passed all 16 tests and the strict renderer typecheck exited 0.

| Capture | Phase | Track position | Speed | Mean / std / colors | After SHA-256 |
| --- | --- | ---: | ---: | --- | --- |
| Grid | grid | 773.9 m | 0.0 m/s | 59.5 / 53.8 / 616 | `c3d3eaca5eecf18f3a54d4433309bf394ed7f4928821ec7a3e66d06d92dd61af` |
| Underway | racing | 30.4 m | 17.5 m/s | 57.5 / 50.3 / 550 | `604d1a46f404332aad9ac23300118a83f358598baf83d405e1941d5f77c08aa6` |
| Bend | racing | 166.6 m | 22.6 m/s | 70.7 / 54.4 / 451 | `767f8c8f597a4d2f0bbaa389a95c845cbbf9b2dca869ab09d0cebbca014d1df7` |

`node tests/harbor-smoke.mjs` also passed: live native WebGPU, changing nonblank renders, acceleration and steering, pause/resume, reset, handbrake, focus-loss pause, and no page or console errors.

## Independent observations

- Water observer (`ses_d7e081d93ffeKQBh7z41kAcfwJ`) opened all six PNGs. The dusk palette was consistent, but the exposed water was too narrow at full-frame scale to verify ripple or reflection breakup confidently. The large reflective surface in the bend is road/quay, not useful evidence of water.
- Car observer (`ses_d7e081daeffeQ5fpHb6ahFq8Vf`) opened all six PNGs. They confirmed cleaner separation of tail lamps, fascia, glass and body panels, and saw no halo or floating car. They could not confirm the subtle change in tire grounding at full-frame scale; the body still reads as stylized.
- Water-detail observer (`ses_d7e06b0b3ffeJ7gP9HCn8g28oF`) opened both `harbor-grid-water-detail.png` crops (635×205, identical grid offset, unscaled). They found the directional ripples and broken warm highlight more believable than the flat baseline, with mild stripe repetition remaining. This is still-image evidence only.

Formal cross-family code review (`ses_d7e090357ffeVz4TYRi8Wj70ob`) found no blockers. Remaining low-risk notes: closely spaced decal/ground and glint/water layers could merit motion checks, and the shadow approximates the shoulder height when off track. A search of source and tests found no stale water-helper references or additional callers of the changed shadow helper.
