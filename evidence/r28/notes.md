# R28 — modern lower fastback greenhouse, flush pillars, no roof rails

Targets the R26 review's main silhouette cue (vintage rally coupe / exposed roll-cage pillars).
Changes in `src/view/cars.ts`, geometry invariants in `tests/harbor-car-geometry.mjs`.

## Changes
- `HERO_CABIN` exported and updated: yT 1.37→1.33 (lower roof), xT 0.515→0.54 (less pinched roof),
  zTF 0.2→0.14 (more raked windscreen), zBR −1.26→−1.30 and zTR −0.74→−0.64 (longer fastback rear glass,
  shorter roof). Rear-glass normal updated to [0, 0.865, −0.505].
- Roof shell (`heroRoofGeometry`): stations shortened to −0.69..0.20, base yc 1.348 − 0.01 taper,
  W 0.57→0.545; y range now 1.302–1.384 (was 1.34–1.428); covers glass top edge.
- Pillars: removed the two full-length roof-rail bars; replaced round-tube struts with slim flat
  rounded panels (`panelBetween`): body-colour A pillar width 0.052, body-colour C pillar 0.085,
  thin black B pillar 0.03, all aligned to the new roof/glass corners and planted at hull shoulder.
- Cockpit: headrest y 1.255→1.235, seat back y 1.045→1.035, bench z −0.84→−0.82, dash z 0.34→0.31 so
  all interior parts stay inside the smaller/raked cabin. Geometry test enforces containment.
- Geometry tests updated to the new roof/cabin envelope; added exported `HERO_CABIN` use.

## Checks
- `node tests/harbor-car-geometry.mjs` → PASS (hull 486 v, cabin 140 v, roof y 1.302..1.384, width 0.57→0.55).
- strict renderer `tsc` → STRICT_OK; `npm run typecheck` → TYPECHECK_OK; `npm test` → 19/19; native
  WebGPU smoke → HARBOR SMOKE PASS.
- `node tests/harbor-evidence.mjs evidence/r28 --front --wheels` → HARBOR EVIDENCE PASS; locks
  +0.550/−0.550 rad; 9×1080p + crop.

| Image | SHA-256 |
|---|---|
| grid | `5f09487f71756572dfe4966d6be5be5bb86c6f89f97908a94361d1adc812c611` |
| hero crop | `6d5e79c92d44ec55136b3e81b09934e934f8087d18d7d33e1af97a0d41a16e40` |
| underway | `c42e447d0aa633b7b474c12e8a042cbc726ddb0b9b36cabbb8f264f113fa98b5` |
| bend | `e23ca8ce4191b2bbf68e15cacdf9b3e94a53026646ab2364ec33294afcd594f5` |
| front | `bfde7f125875c68bdaedf70fddce64580b39969845716c2f289db5568be7d83e` |
| left straight | `f4beaf5db594268f067b595d8d11e383b02bb41006680a9bb1529b90b21782bc` |
| left lock | `72c9730d975cba5afe2561b6a5feaa982b856d0f3cbe948fea28166591a1c591` |
| right straight | `038434a9005a49dcf4c5cbd1d6eb44f97e4f5f295084748cf54706f9bcf32c34` |
| right lock | `357041e1cf54d8a59037d6e8e8092542ed1111c42aea4cac70978174d576d78b` |

Intermediate: `evidence/r28-test/` (same geometry, before final recapture) — not accepted.

## Independent review (pending)
`r28-silhouette` (Claude Sonnet pro vision).
