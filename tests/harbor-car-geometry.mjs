// Focused geometry invariants for the hero-only R3 car body/glass refinement.
// Run: node tests/harbor-car-geometry.mjs (assert-based; exit 1 on failure).
import assert from "node:assert/strict";
import * as cars from "../src/view/cars.ts";
import { heroHullGeometry, heroCabinGeometry, heroRearGlassReflectionGeometry, heroDucktailGeometry, heroDeckY, DUCKTAIL_SPAN, heroRoofGeometry, heroSideX, heroSideDecalGeometry, HERO_WHEEL_FIT, HERO_COCKPIT, HERO_CABIN, heroQuarterGeometry } from "../src/view/cars.ts";

const finite = (v) => Number.isFinite(v);
const verts = (g) => {
  const pos = g.getAttribute("position");
  const out = [];
  for (let i = 0; i < pos.count; i++) out.push([pos.getX(i), pos.getY(i), pos.getZ(i)]);
  return out;
};
const checkCommon = (g, label) => {
  const pos = g.getAttribute("position");
  const norm = g.getAttribute("normal");
  assert.ok(pos && pos.count > 0, `${label}: has positions`);
  assert.ok(norm && norm.count === pos.count, `${label}: has matching normals`);
  for (let i = 0; i < pos.count; i++) {
    assert.ok(finite(pos.getX(i)) && finite(pos.getY(i)) && finite(pos.getZ(i)), `${label}: finite position ${i}`);
    const nx = norm.getX(i), ny = norm.getY(i), nz = norm.getZ(i);
    assert.ok(finite(nx) && finite(ny) && finite(nz), `${label}: finite normal ${i}`);
    const len = Math.hypot(nx, ny, nz);
    assert.ok(len > 0.5 && len < 1.5, `${label}: normal length ${len} at ${i}`);
  }
  return pos.count;
};

// --- hero hull: real lofted cross-sections, mirrored, crowned deck, rounded/tapered tail ---
const hull = heroHullGeometry();
const hullCount = checkCommon(hull, "heroHull");
assert.ok(hullCount > 300, `heroHull: real loft resolution (verts=${hullCount})`);
assert.ok(hull.index && hull.index.count / 3 > 300, "heroHull: triangulated surface");
const hv = verts(hull);
const mirrorMissing = hv.filter(([x, y, z]) => !hv.some(([mx, my, mz]) => Math.abs(mx + x) < 1e-3 && Math.abs(my - y) < 1e-3 && Math.abs(mz - z) < 1e-3));
assert.equal(mirrorMissing.length, 0, `heroHull: left/right symmetric (${mirrorMissing.length} unmatched)`);
const bounds = (list) => list.reduce((b, [x, y, z]) => ({
  minX: Math.min(b.minX, x), maxX: Math.max(b.maxX, x),
  minY: Math.min(b.minY, y), maxY: Math.max(b.maxY, y),
  minZ: Math.min(b.minZ, z), maxZ: Math.max(b.maxZ, z),
}), { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, minZ: Infinity, maxZ: -Infinity });
const hb = bounds(hv);
assert.ok(hb.minZ > -2.17 && hb.maxZ < 2.19, `heroHull: tight z length (${hb.minZ.toFixed(3)}..${hb.maxZ.toFixed(3)})`);
assert.ok(hb.maxX < 0.91 && hb.maxX > 0.85, `heroHull: rear haunch width (${hb.maxX.toFixed(3)})`);
assert.ok(hb.minY > 0.27 && hb.maxY < 1.08, `heroHull: tight height (${hb.minY.toFixed(3)}..${hb.maxY.toFixed(3)})`);

// R9: rocker/underbody vertex shade darkens the lower hull, brightest at the deck
const hullCol = hull.getAttribute("color");
assert.ok(hullCol && hullCol.count === hullCount, "heroHull: per-vertex shade attribute");
let lowShade = 0, lowN = 0, topShade = 0, topN = 0;
for (let i = 0; i < hullCount; i++) {
  const c = hullCol.getX(i);
  assert.ok(c >= 0.5 && c <= 1, `heroHull: shade in range at ${i} (${c})`);
  const y = hull.getAttribute("position").getY(i);
  if (y < 0.42) { lowShade += c; lowN++; }
  if (y > 0.9) { topShade += c; topN++; }
}
assert.ok(lowN > 0 && topN > 0, "heroHull: lower and upper vertices present");
assert.ok(lowShade / lowN < (topShade / topN) - 0.15, `heroHull: rocker darker than deck (${(lowShade / lowN).toFixed(3)} vs ${(topShade / topN).toFixed(3)})`);

// R10: coupe plan shape — rear haunches fuller than the door waist
const haunchWidth = Math.max(...hv.filter(([, , z]) => z > -1.6 && z < -1.05).map(([x]) => Math.abs(x)));
const waistWidth = Math.max(...hv.filter(([, , z]) => z > -0.4 && z < 0.4).map(([x]) => Math.abs(x)));
assert.ok(haunchWidth - waistWidth > 0.06, `heroHull: rear haunch clearly wider than door waist (${haunchWidth.toFixed(3)} vs ${waistWidth.toFixed(3)})`);

// R12: sculpted rear shoulder — upper body tucks in over the haunch, flank stays wider than shoulder
const quarterBand = hv.filter(([, , z]) => z > -1.38 && z < -1.15);
const quarterFlank = Math.max(...quarterBand.filter(([, y]) => y > 0.58 && y < 0.78).map(([x]) => Math.abs(x)));
const quarterShoulder = Math.max(...quarterBand.filter(([, y]) => y > 0.9).map(([x]) => Math.abs(x)));
assert.ok(quarterFlank - quarterShoulder > 0.05, `heroHull: shoulder tucked inside rear flank (${quarterFlank.toFixed(3)} vs ${quarterShoulder.toFixed(3)})`);

const trunkBand = hv.filter(([, , z]) => z > -1.66 && z < -1.54);
assert.ok(trunkBand.length >= 16, `heroHull: trunk stations present (${trunkBand.length})`);
const centerY = Math.max(...trunkBand.filter(([x]) => Math.abs(x) < 0.04).map(([, y]) => y));
const edgeY = Math.max(...trunkBand.filter(([x]) => Math.abs(x) > 0.5).map(([, y]) => y));
assert.ok(centerY - edgeY > 0.02, `heroHull: crowned trunk/quarter cross-section (center ${centerY.toFixed(3)} vs edge ${edgeY.toFixed(3)})`);

const tailWidth = Math.max(...hv.filter(([, , z]) => z < -2.05).map(([x]) => Math.abs(x)));
const midWidth = Math.max(...hv.filter(([, , z]) => Math.abs(z) < 0.5).map(([x]) => Math.abs(x)));
assert.ok(tailWidth > 0.7, `heroHull: tail still fits fascia/lamps (half-width ${tailWidth.toFixed(3)})`);
assert.ok(midWidth - tailWidth > 0.04, `heroHull: rounded/tapered fender-to-tail width (${midWidth.toFixed(3)} -> ${tailWidth.toFixed(3)})`);

// --- R22 cockpit silhouettes stay inside the glass wedge and below the roof ---
{
  const parts = [
    HERO_COCKPIT.dash, HERO_COCKPIT.seatBack, HERO_COCKPIT.seatBase,
    HERO_COCKPIT.headrest, HERO_COCKPIT.bench,
    { at: HERO_COCKPIT.steering.at, size: [0.3, 0.3, 0.1], tilt: HERO_COCKPIT.steering.tilt },
  ];
  const { xB, xT, yB, yT, zBF, zTF, zBR, zTR } = HERO_CABIN;
  for (const { at, size, tilt = 0 } of parts) {
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
      const x = sx * size[0] / 2, y = sy * size[1] / 2, z = sz * size[2] / 2;
      const ry = y * Math.cos(tilt) - z * Math.sin(tilt), rz = y * Math.sin(tilt) + z * Math.cos(tilt);
      const wy = at[1] + ry, wx = at[0] + x, wz = at[2] + rz;
      const t = Math.max(0, Math.min(1, (wy - yB) / (yT - yB)));
      assert.ok(wy > 0.5 && wy < yT - 0.015, `cockpit part stays inside hull and below roof at y=${wy.toFixed(3)}`);
      assert.ok(Math.abs(wx) < xB + (xT - xB) * t - 0.025, `cockpit part inside side glass at |x|=${Math.abs(wx).toFixed(3)}`);
      assert.ok(wz < zBF + (zTF - zBF) * t - 0.02, "cockpit part behind windscreen");
      assert.ok(wz > zBR + (zTR - zBR) * t + 0.02, "cockpit part ahead of rear glass");
    }
  }
}

// --- R29: body-colour C-pillar sail panels sit just outside the side glass and point to the roof ---
for (const side of [1, -1]) {
  const q = heroQuarterGeometry(side);
  checkCommon(q, `quarter${side}`);
  const qv = verts(q);
  const { xB, xT, yB, yT, zBR } = HERO_CABIN;
  for (const [x, y, z] of qv) {
    const planeX = xB + (xT - xB) * Math.max(0, Math.min(1, (y - yB) / (yT - yB)));
    assert.ok(Math.sign(x) === side, `quarter${side}: on its own side`);
    assert.ok(Math.abs(x) - planeX > 0.004 && Math.abs(x) - planeX < 0.01, `quarter${side}: hugs glass plane (gap ${(Math.abs(x) - planeX).toFixed(4)})`);
    assert.ok(z >= zBR - 1e-3 && y <= yT + 0.003, `quarter${side}: covers rear glass corner`);
  }
  const qn = q.getAttribute("normal");
  assert.ok(Math.sign(qn.getX(0)) === side, `quarter${side}: faces outward`);
}

// --- hero cabin: curved rear glass follows deck crown, bows for reflection, seals to roof/side ---
const cabin = heroCabinGeometry();
const cabinCount = checkCommon(cabin, "heroCabin");
assert.ok(cabinCount > 120, `heroCabin: curved rear glass tessellated (verts=${cabinCount})`);
const cv = verts(cabin);
const cb = bounds(cv);
assert.ok(cb.minX > -0.79 && cb.maxX < 0.79 && cb.minY > 0.93 && cb.minY < 0.96 && cb.maxY < 1.50, `heroCabin: fits roof/pillars (${cb.minX.toFixed(3)}..${cb.maxX.toFixed(3)}, y ${cb.minY.toFixed(3)}..${cb.maxY.toFixed(3)})`);
assert.ok(cb.minZ > -1.34 && cb.maxZ < 0.62, `heroCabin: tight z bounds (${cb.minZ.toFixed(3)}..${cb.maxZ.toFixed(3)})`);

// R28: lower, wider-top, longer-raked modern greenhouse — roof edge narrower than the beltline
const cabinTopW = Math.max(...cv.filter(([, y]) => y > 1.3).map(([x]) => Math.abs(x)));
const cabinBeltW = Math.max(...cv.filter(([, y]) => y < 0.97).map(([x]) => Math.abs(x)));
assert.ok(cabinBeltW - cabinTopW > 0.22, `heroCabin: tapered tumblehome (belt ${cabinBeltW.toFixed(3)} vs roof ${cabinTopW.toFixed(3)})`);
assert.ok(cabinTopW < 0.56, `heroCabin: narrow roof edge (${cabinTopW.toFixed(3)})`);

const rearVertices = cv.filter(([, , z]) => z < -0.7);
const bottomEdges = rearVertices.filter(([x, y]) => Math.abs(x) > 0.7 && y < 0.97);
const bottomCenter = rearVertices.filter(([x, y]) => Math.abs(x) < 0.03 && y < 1.06);
assert.ok(bottomEdges.length > 0 && bottomCenter.length > 0, "heroCabin: rear glass bottom edge + center present");
const edgeBottomY = Math.min(...bottomEdges.map(([, y]) => y));
const centerBottomY = Math.max(...bottomCenter.map(([, y]) => y));
assert.ok(centerBottomY - edgeBottomY > 0.03, `heroCabin: rear glass bottom follows crowned deck (${edgeBottomY.toFixed(3)} -> ${centerBottomY.toFixed(3)})`);
const centerRear = rearVertices.filter(([x]) => Math.abs(x) < 0.03).sort((a, b) => a[1] - b[1]);
assert.ok(centerRear.length >= 4, "heroCabin: curved rear glass has centerline rows");
const y0 = centerRear[0][1], y1 = centerRear[centerRear.length - 1][1];
let maxBow = 0;
for (const [, y, z] of centerRear) {
  const t = (y - y0) / Math.max(1e-6, y1 - y0);
  const linearZ = centerRear[0][2] + (centerRear[centerRear.length - 1][2] - centerRear[0][2]) * t;
  maxBow = Math.max(maxBow, Math.abs(z - linearZ));
}
assert.ok(maxBow > 0.015, `heroCabin: rear glass is bowed/curved, not planar (bow ${maxBow.toFixed(3)})`);

// --- R4: rear-glass reflection overlay sits just outside the glass, with a vertical sky gradient ---
const refl = heroRearGlassReflectionGeometry();
const reflCount = checkCommon(refl, "heroReflection");
const uv = refl.getAttribute("uv");
assert.ok(uv && uv.count === reflCount, "heroReflection: uv attribute for every vertex");
let vMin = Infinity;
let vMax = -Infinity;
for (let i = 0; i < uv.count; i++) {
  const v = uv.getY(i);
  assert.ok(Number.isFinite(uv.getX(i)) && Number.isFinite(v), `heroReflection: finite uv ${i}`);
  vMin = Math.min(vMin, v);
  vMax = Math.max(vMax, v);
}
assert.ok(vMax - vMin > 0.95, `heroReflection: vertical gradient spans the glass (${vMin.toFixed(2)}..${vMax.toFixed(2)})`);
// every overlay vertex must sit 1.5-6 mm outside the matching rear-glass vertex (rearward and slightly up)
const rearGlass = cv.filter(([, , z]) => z < -0.6);
let unmatched = 0;
let wrongOffset = 0;
for (const [x, y, z] of verts(refl)) {
  let best = null;
  let bestD = Infinity;
  for (const [cx, cy, cz] of rearGlass) {
    const d = Math.hypot(cx - x, cy - y);
    if (d < bestD) {
      bestD = d;
      best = [cx, cy, cz];
    }
  }
  if (!best || bestD > 6e-3) {
    unmatched++;
    continue;
  }
  const dz = z - best[2];
  if (!(dz < -1.5e-3 && dz > -6e-3) || !(y - best[1] > 0)) wrongOffset++;
}
assert.equal(unmatched, 0, `heroReflection: follows the rear glass surface (${unmatched} unmatched)`);
assert.equal(wrongOffset, 0, `heroReflection: sits outside the glass without z-fighting (${wrongOffset} wrong offsets)`);

// --- R14: hero ducktail grows out of the trunk lid: above the deck everywhere, flush at the leading
// edge and ends, kicked up at the trailing edge, facing up, and well below the old pedestal wing ---
// heroDeckY must reproduce the lofted hull's own top vertices (otherwise "above the deck" means nothing)
let deckErr = 0;
for (const [x, y, z] of hv) {
  if (z < -1.6 && z > -2.07 && Math.abs(x) < 0.66 && y > 0.85) deckErr = Math.max(deckErr, Math.abs(heroDeckY(x, z) - y));
}
// No daylight under the glazing, including between the pillars. Check the actual loft lobes,
// not just its height sampler (which clamps outside the shoulder).
for (const z of new Set(hv.map(p => p[2]).filter(z => z >= -1.30 && z <= 0.60))) {
  assert.ok(hv.some(([x, y, at]) => at === z && x >= 0.77 && y >= 0.945),
    `heroHull: shoulder supports side glass at z=${z}`);
}
for (const [x, y, z] of cv.filter(([, y]) => y < 1)) {
  assert.ok(heroDeckY(x, z) >= y, `heroHull: glass seated at ${x}, ${y}, ${z}`);
}
for (const end of [-1, 1]) {
  assert.ok(hv.some(([x, y, z]) => end * z > 2.10 && x > 0.6 && y < 0.35),
    `heroHull: bumper wraps down to undertray at end ${end}`);
}
assert.ok(deckErr < 1e-4, `heroDeckY: matches hull top vertices (max err ${deckErr.toExponential(2)})`);
// R17: heroSideX reproduces the hull's own side vertices (rocker → shoulder), so decals can hug the body
let sideErr = 0, sideN = 0;
for (const [x, y, z] of hv) {
  if (x > 0.3 && y > 0.4 && y < 0.95 && Math.abs(z) < 1.9) {
    sideErr = Math.max(sideErr, Math.abs(heroSideX(y, z) - x));
    sideN++;
  }
}
assert.ok(sideN > 40 && sideErr < 2e-3, `heroSideX: matches hull side (${sideN} verts, max err ${sideErr.toExponential(2)})`);
// door roundels wrap the door 2–8 mm off the paint on both sides (the flat plane used to float ~10 cm off)
for (const side of [1, -1]) {
  const dec = heroSideDecalGeometry(side, -0.14, 0.66, 0.44);
  checkCommon(dec, `roundel${side}`);
  let worst = 0;
  for (const [x, y, z] of verts(dec)) {
    assert.ok(Math.sign(x) === side, `roundel${side}: on its own side`);
    const gap = Math.abs(x) - heroSideX(y, z);
    assert.ok(gap > 0.002 && gap < 0.008, `roundel${side}: hugs the door (gap ${gap.toFixed(4)} at y ${y.toFixed(2)} z ${z.toFixed(2)})`);
    worst = Math.max(worst, gap);
  }
  const n = dec.getAttribute("normal");
  assert.ok(Math.sign(n.getX(60)) === side, `roundel${side}: faces outward`);
  // The decal's vertices can clear the door while a triangle cuts across its raised crease.
  const points = verts(dec);
  for (let i = 0; i < dec.index.count; i += 3) {
    const tri = [0, 1, 2].map(j => points[dec.index.getX(i + j)]);
    for (const [j, [x, y, z]] of tri.entries()) {
      const [a, b, c] = tri[(j + 1) % 3];
      assert.ok(Math.abs(x + a) / 2 > heroSideX((y + b) / 2, (z + c) / 2), `roundel${side}: clears door crease between vertices`);
    }
  }
}

// Wheel faces must sit under painted lips, not black trim over an unbroken shell.
assert.equal(typeof cars.heroWheelArchGeometry, "function", "shared painted flares and recessed liners");
{
  const { lip, liner } = cars.heroWheelArchGeometry();
  assert.equal(lip.getAttribute("color").count, checkCommon(lip, "lip"));
  checkCommon(liner, "liner");
  const { radius, width, frontX, rearX, frontZ, rearZ, backX, cutRadius, lipRadius } = cars.HERO_WHEEL_FIT;
  const halfWidth = width / 2 + 0.025; // include the outer spoke faces
  const wheelSphere = Math.hypot(radius, halfWidth);
  assert.ok(lipRadius < cutRadius, "painted return overlaps the cut");
  const pv = verts(lip), lv = verts(liner);
  for (const side of [-1, 1]) {
    for (const [axle, track, lock] of [[frontZ, frontX, 0.6], [rearZ, rearX, 0]]) {
      const here = ([x, , z]) => Math.sign(x) === side && Math.abs(z - axle) < 0.55;
      assert.ok(pv.filter(here).every(([x]) => Math.abs(x) < track + 0.205), "flare stays within 7 cm of the tyre face");
      const edge = pv.filter(p => here(p) && Math.abs(Math.hypot(p[1] - radius, p[2] - axle) - lipRadius) < 1e-5);
      assert.ok(edge.length > 20 && edge.every(p => lv.some(q => q.every((v, i) => v === p[i]))), "continuous lip to liner join");
      const crown = edge.filter(([, y, z]) => y > radius && Math.abs(z - axle) < 0.035);
      assert.ok(crown.length && crown.every(([x, y, z]) =>
        y > 2 * radius + 0.04 && Math.abs(x) > track + halfWidth + 0.012 &&
        Math.abs(x) > heroSideX(y, z) && Math.abs(x) < heroSideX(y, z) + 0.11), "painted crown covers wheel");
      const reach = halfWidth * Math.cos(lock) + radius * Math.sin(lock);
      assert.ok(track - reach > backX + 0.012, "back wall clears full steer");
      assert.ok(lv.filter(p => here(p) && Math.abs(Math.abs(p[0]) - backX) < 1e-6).length > 20, "recessed back wall");
    }
  }
  // Project each triangle onto its radial axis: even the closest edge must miss the swept wheel.
  for (const [g, points] of [[lip, pv], [liner, lv]]) {
    for (let i = 0; i < g.index.count; i += 3) {
      const tri = [0, 1, 2].map(j => points[g.index.getX(i + j)]);
      if (g === liner && tri.every(([x]) => Math.abs(Math.abs(x) - backX) < 1e-6)) continue;
      const axle = tri[0][2] > 0 ? frontZ : rearZ;
      const yz = tri.map(([, y, z]) => [y - radius, z - axle]);
      const ny = yz.reduce((s, [y]) => s + y, 0), nz = yz.reduce((s, [, z]) => s + z, 0);
      assert.ok(yz.every(([y, z]) => (ny * y + nz * z) / Math.hypot(ny, nz) > wheelSphere + 0.01),
        "arch triangle clears steering and spin envelope");
    }
  }
}
const duck = heroDucktailGeometry();
const duckCount = checkCommon(duck, "heroDucktail");
const dv = verts(duck);
const db = bounds(dv);
let below = 0, maxLift = 0, leadLift = 0, endLift = 0;
for (const [x, y, z] of dv) {
  const lift = y - heroDeckY(x, z);
  if (lift < -0.02) below++; // trailing-face bottom row tucks ≤ 12 mm under the deck line
  maxLift = Math.max(maxLift, lift);
  if (z > -1.63) leadLift = Math.max(leadLift, lift);
  if (Math.abs(x) > 0.63) endLift = Math.max(endLift, lift);
}
assert.equal(below, 0, `heroDucktail: never sinks into the deck (${below} verts)`);
assert.ok(maxLift > 0.07 && maxLift < 0.11, `heroDucktail: lip kick ${maxLift.toFixed(3)}m`);
assert.ok(leadLift < 0.01 && endLift < 0.01, `heroDucktail: flush leading edge/ends (${leadLift.toFixed(3)}, ${endLift.toFixed(3)})`);
assert.ok(db.maxX <= DUCKTAIL_SPAN + 1e-6 && db.maxX < tailWidth, `heroDucktail: inside the tail width (${db.maxX.toFixed(3)})`);
assert.ok(db.minZ > -2.06 && db.maxZ < -1.6 && db.maxY < 1.05, `heroDucktail: integrated on the deck (z ${db.minZ.toFixed(3)}..${db.maxZ.toFixed(3)}, top ${db.maxY.toFixed(3)})`);
const dn = duck.getAttribute("normal");
let upCenter = 0;
for (let i = 0; i < dn.count; i++) if (Math.abs(dv[i][0]) < 0.05 && dv[i][2] > -1.9 && dn.getY(i) > 0.5) upCenter++;
assert.ok(upCenter >= 3, `heroDucktail: top skin faces up (${upCenter})`);
assert.ok(duck.getAttribute("color")?.count === duckCount, "heroDucktail: per-vertex shade attribute");

// --- R13: lofted hero roof shell in car space — crowned, tapered to the header, caps the glass ---
const roof = heroRoofGeometry();
const roofCount = checkCommon(roof, "heroRoof");
const rv = verts(roof);
const rb = bounds(rv);
assert.ok(roofCount > 80, `heroRoof: lofted shell (verts=${roofCount})`);
const roofRearW = Math.max(...rv.filter(([, , z]) => z < -0.68).map(([x]) => Math.abs(x)));
const roofFrontW = Math.max(...rv.filter(([, , z]) => z > 0.19).map(([x]) => Math.abs(x)));
assert.ok(roofRearW - roofFrontW > 0.02, `heroRoof: tapers toward windscreen header (${roofRearW.toFixed(3)} -> ${roofFrontW.toFixed(3)})`);
// absolute car-space placement: must sit on the lowered greenhouse top (y ~1.31–1.38), not offset twice
assert.ok(rb.minY > 1.29 && rb.maxY < 1.43 && rb.maxY - rb.minY > 0.06, `heroRoof: crowned shell at roof height (y ${rb.minY.toFixed(3)}..${rb.maxY.toFixed(3)})`);
assert.ok(rb.minZ > -0.85 && rb.minZ < cb.minZ + 0.7 && rb.maxZ < 0.3, `heroRoof: spans glass tops in z (${rb.minZ.toFixed(3)}..${rb.maxZ.toFixed(3)})`);
const glassTopW = Math.max(...cv.filter(([, y]) => y > 1.3).map(([x]) => Math.abs(x)));
assert.ok(roofRearW >= glassTopW, `heroRoof: covers glass top edge (${roofRearW.toFixed(3)} >= ${glassTopW.toFixed(3)})`);
const roofCol = roof.getAttribute("color");
assert.ok(roofCol && roofCol.count === roofCount, "heroRoof: per-vertex shade attribute");

console.log(`CAR GEOMETRY PASS — hero hull ${hullCount} verts / ${hull.index.count / 3} tris, crown ${(centerY - edgeY).toFixed(3)}m, tail half-width ${tailWidth.toFixed(3)}m; hero cabin ${cabinCount} verts, rear crown ${(centerBottomY - edgeBottomY).toFixed(3)}m, bow ${maxBow.toFixed(3)}m; reflection overlay ${reflCount} verts; ducktail ${duckCount} verts lift ${maxLift.toFixed(3)}m; hero roof ${roofCount} verts y ${rb.minY.toFixed(3)}..${rb.maxY.toFixed(3)} (${roofRearW.toFixed(2)} -> ${roofFrontW.toFixed(2)} half-width)`);
