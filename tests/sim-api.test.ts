import test from "node:test";
import assert from "node:assert/strict";
import {
  FIXED_DT,
  HARBOR,
  HERO_CAR,
  buildCourse,
  courseSampleAt,
  createRace,
  projectOnCourse,
  resetPlayer,
  snapshotRace,
  stepRace,
  type RaceInput,
  type TrackSample,
} from "../src/sim/index.ts";

const IDLE: RaceInput = { throttle: 0, brake: 0, steer: 0, handbrake: false };

function segmentsCross(a: TrackSample, b: TrackSample, c: TrackSample, d: TrackSample): boolean {
  const o = (p: TrackSample, q: TrackSample, r: TrackSample) =>
    Math.sign((q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x));
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
}

test("public constants and defaults", () => {
  assert.equal(FIXED_DT, 1 / 120);
  assert.ok(HARBOR.length > 600 && HARBOR.length < 1100, `harbor length ${HARBOR.length}`);
  assert.ok(HERO_CAR.mass > 500);
  assert.ok(HERO_CAR.maxSpeed > 25);
});

test("HARBOR track is closed, smooth, uniform and never intersects itself", () => {
  const n = HARBOR.samples.length;
  const ds = HARBOR.length / n;
  assert.equal(n, HARBOR.sampleCount);
  for (let i = 0; i < n; i++) {
    const s = HARBOR.samples[i];
    assert.ok(Math.abs(s.s - i * ds) < 1e-6);
    // unit tangent and right-hand lateral vector: at yaw 0 tangent = +z, lateral = +x
    assert.ok(Math.abs(Math.hypot(s.tx, s.tz) - 1) < 1e-6);
    assert.ok(Math.abs(Math.hypot(s.nx, s.nz) - 1) < 1e-6);
    assert.ok(Math.abs(s.tx * s.nx + s.tz * s.nz) < 1e-9);
    const next = HARBOR.samples[(i + 1) % n];
    const gap = Math.hypot(next.x - s.x, next.z - s.z);
    assert.ok(Math.abs(gap - ds) < 0.05, `gap ${gap} at ${i}`);
    assert.ok(Math.abs(s.curvature) < 0.06, `curvature ${s.curvature} at s=${s.s}`);
  }
  // start line heading is +z, lateral +x
  const start = HARBOR.samples[0];
  assert.ok(Math.abs(start.x) < 0.05 && Math.abs(start.z) < 0.05, `start at ${start.x},${start.z}`);
  assert.ok(start.tz > 0.999, `start tangent ${start.tx},${start.tz}`);
  assert.ok(start.nx > 0.999);
  // no self intersections
  let crosses = 0;
  for (let i = 0; i < n; i++) {
    for (let k = i + 12; k < n; k++) {
      if (i === 0 && k >= n - 12) continue;
      if (segmentsCross(HARBOR.samples[i], HARBOR.samples[(i + 1) % n], HARBOR.samples[k], HARBOR.samples[(k + 1) % n])) crosses++;
    }
  }
  assert.equal(crosses, 0);
  // rails stay clear of each other (non-neighbouring parts of the loop do not overlap)
  for (let i = 0; i < n; i += 4) {
    const a = HARBOR.samples[i];
    for (let k = i + 4; k < n; k += 4) {
      // only compare stretches that are far apart along the loop (skip neighbours across the start line too)
      if (Math.min(k - i, n - (k - i)) < 70) continue;
      const b = HARBOR.samples[k];
      const d = Math.hypot(a.x - b.x, a.z - b.z);
      assert.ok(d > a.halfWidth + b.halfWidth + 2, `track too close at s=${a.s.toFixed(0)} and s=${b.s.toFixed(0)}: ${d.toFixed(1)}m`);
    }
  }
});

test("HARBOR exposes bounds, edges, checkpoints and distinct sections", () => {
  const minX = Math.min(...HARBOR.samples.map((s) => s.x));
  const maxX = Math.max(...HARBOR.samples.map((s) => s.x));
  const minZ = Math.min(...HARBOR.samples.map((s) => s.z));
  const maxZ = Math.max(...HARBOR.samples.map((s) => s.z));
  assert.ok(HARBOR.bounds.minX <= minX && HARBOR.bounds.maxX >= maxX);
  assert.ok(HARBOR.bounds.minZ <= minZ && HARBOR.bounds.maxZ >= maxZ);

  for (const s of HARBOR.samples) {
    assert.ok(s.width > 8 && s.width < 24, `width ${s.width}`);
    assert.equal(s.width, s.halfWidth * 2);
    // left/right rail points sit on the lateral axis at +/- halfWidth
    assert.ok(Math.abs(s.rightX - (s.x + s.nx * s.halfWidth)) < 1e-6);
    assert.ok(Math.abs(s.leftX - (s.x - s.nx * s.halfWidth)) < 1e-6);
    assert.ok(Math.abs(s.leftZ - (s.z - s.nz * s.halfWidth)) < 1e-6);
  }

  const kinds = new Set(HARBOR.regions.map((r) => r.kind));
  for (const kind of ["straight", "bend", "hairpin", "sweeper", "corner"]) assert.ok(kinds.has(kind as never), `region kind ${kind}`);

  const dock = HARBOR.regions.find((r) => r.id === "dock-straight")!;
  const dockLen = dock.endS > dock.startS ? dock.endS - dock.startS : dock.endS + HARBOR.length - dock.startS;
  assert.ok(dockLen >= 140, `dock straight ${dockLen}m`);
  for (let s = dock.startS; s < dock.startS + dockLen; s += 5) {
    const sample = courseSampleAt(HARBOR, s);
    assert.ok(Math.abs(sample.curvature) < 0.006, `dock curvature ${sample.curvature} at s=${sample.s.toFixed(1)}`);
  }

  // hairpin is clearly tighter than the broad drift bend
  const zone = HARBOR.zones[0];
  assert.equal(zone.id, "drift-bend");
  let bendMax = 0;
  for (let s = zone.startS; s <= zone.endS; s += 2) bendMax = Math.max(bendMax, Math.abs(courseSampleAt(HARBOR, s).curvature));
  const hairpin = HARBOR.regions.find((r) => r.kind === "hairpin")!;
  let hairpinMax = 0;
  for (let s = hairpin.startS; s <= hairpin.endS; s += 1) hairpinMax = Math.max(hairpinMax, Math.abs(courseSampleAt(HARBOR, s).curvature));
  // broad bend: radius stays above 40 m through the whole zone (hairpin is ~25 m)
  assert.ok(1 / bendMax > 40, `drift bend radius ${1 / bendMax}`);
  assert.ok(hairpinMax / bendMax > 1.4, `hairpin ${1 / hairpinMax}m vs bend ${1 / bendMax}m`);
  // drift bend is widened
  const zoneMid = courseSampleAt(HARBOR, (zone.startS + zone.endS) / 2);
  const dockSample = courseSampleAt(HARBOR, 40);
  assert.ok(zoneMid.width > dockSample.width + 2, `zone width ${zoneMid.width} vs dock ${dockSample.width}`);

  // one mild elevation, flat at start/finish and on the dock straight
  const ys = HARBOR.samples.map((s) => s.y);
  const rise = Math.max(...ys) - Math.min(...ys);
  assert.ok(rise > 1.5 && rise < 6, `elevation ${rise}`);
  assert.ok(Math.abs(courseSampleAt(HARBOR, 0).y) < 0.05);
  assert.ok(Math.abs(courseSampleAt(HARBOR, 60).y) < 0.05);

  // ordered checkpoints, first at start/finish
  assert.ok(HARBOR.checkpoints.length >= 6);
  assert.equal(HARBOR.checkpoints[0].s, 0);
  for (let i = 0; i < HARBOR.checkpoints.length; i++) {
    assert.equal(HARBOR.checkpoints[i].index, i);
    if (i > 0) assert.ok(HARBOR.checkpoints[i].s > HARBOR.checkpoints[i - 1].s);
  }
  // grid slots sit behind the start line on the dock straight
  assert.ok(HARBOR.grid.length >= 4);
  for (const slot of HARBOR.grid) {
    assert.ok(slot.s > HARBOR.length - 40 && slot.s < HARBOR.length);
    assert.ok(Math.abs(slot.lateral) < dockSample.halfWidth - 1);
  }
});

test("shared samples and projections agree around the whole loop", () => {
  for (let s = 0; s < HARBOR.length; s += 7.3) {
    const sample = courseSampleAt(HARBOR, s);
    const wrapped = courseSampleAt(HARBOR, s + HARBOR.length);
    assert.equal(wrapped.index, sample.index);
    for (const lateral of [0, 1.5, -2.25]) {
      const px = sample.x + sample.nx * lateral;
      const pz = sample.z + sample.nz * lateral;
      const proj = projectOnCourse(HARBOR, px, pz, sample.index);
      assert.ok(Math.abs(proj.s - s) < 0.08, `s ${proj.s} vs ${s}`);
      assert.ok(Math.abs(proj.lateral - lateral) < 1e-3, `lateral ${proj.lateral} vs ${lateral}`);
      // tangent, height and width are arc-length-derived: they must match the shared sample lookup at proj.s
      const atProj = courseSampleAt(HARBOR, proj.s);
      assert.ok(Math.abs(proj.tx - atProj.tx) < 1e-9 && Math.abs(proj.tz - atProj.tz) < 1e-9);
      assert.ok(Math.abs(proj.y - atProj.y) < 1e-9);
      assert.ok(Math.abs(proj.halfWidth - atProj.halfWidth) < 1e-9);
      assert.ok(Math.abs(proj.tx - sample.tx) < 5e-3 && Math.abs(proj.tz - sample.tz) < 5e-3);
      assert.ok(Math.abs(proj.halfWidth - sample.halfWidth) < 0.05);
    }
  }
  // projection without a hint agrees
  const probe = courseSampleAt(HARBOR, 333);
  const noHint = projectOnCourse(HARBOR, probe.x + probe.nx * 2, probe.z + probe.nz * 2);
  assert.ok(Math.abs(noHint.s - 333) < 0.1);
  // signed lateral: + is to the right of travel direction
  const p0 = courseSampleAt(HARBOR, 50);
  const right = projectOnCourse(HARBOR, p0.x + p0.nx * 3, p0.z + p0.nz * 3);
  const left = projectOnCourse(HARBOR, p0.x - p0.nx * 3, p0.z - p0.nz * 3);
  assert.ok(Math.abs(right.lateral - 3) < 0.05 && Math.abs(left.lateral + 3) < 0.05);
  // the rail (bound) sits at lateral = +/- halfWidth, so projecting the rail point returns it
  const railPoint = projectOnCourse(HARBOR, p0.rightX, p0.rightZ);
  assert.ok(Math.abs(railPoint.lateral - railPoint.halfWidth) < 0.03, `rail lateral ${railPoint.lateral} vs ${railPoint.halfWidth}`);
  const leftRail = projectOnCourse(HARBOR, p0.leftX, p0.leftZ);
  assert.ok(Math.abs(leftRail.lateral + leftRail.halfWidth) < 0.03);
});

test("buildCourse supports small custom closed tracks", () => {
  // rounded rectangle-ish loop, 4 control points, with a custom zone
  const course = buildCourse({
    id: "test-oval",
    name: "Test Oval",
    points: [
      [0, -60], [0, 0], [0, 60], [30, 80], [60, 60], [60, 0], [60, -60], [30, -80],
    ],
    baseWidth: 10,
    sampleCount: 360,
    zones: [
      { id: "test-zone", name: "Test Zone", startS: 10, endS: 70 },
    ],
    regions: [{ id: "all", kind: "bend", startS: 0, endS: 1 }],
  });
  assert.equal(course.samples.length, 360);
  assert.ok(course.length > 300);
  assert.equal(course.zones[0].id, "test-zone");
  assert.ok(course.samples[0].width === 10 || Math.abs(course.samples[0].width - 10) < 1e-9);
  const race = createRace(course, HERO_CAR, 1);
  assert.equal(race.course.id, "test-oval");
  assert.equal(race.racers[0].s > course.length - 40, true);
});

test("createRace starts a deterministic grid and snapshot is frozen and detached", () => {
  const a = createRace();
  const b = createRace();
  assert.equal(a.course, HARBOR);
  assert.equal(a.car, HERO_CAR);
  assert.equal(a.lapCount, 3);
  assert.equal(a.time, 0);
  assert.equal(a.step, 0);
  assert.ok(a.racers.length >= 4);
  assert.equal(a.racers[0].isPlayer, true);
  assert.ok(a.racers.slice(1).every((r) => !r.isPlayer && r.isAI));
  assert.ok(a.racers.every((r) => r.lapsCompleted === 0 && r.place >= 1 && r.finished === false));

  // identical step sequences produce identical snapshots
  for (let i = 0; i < 600; i++) {
    const input: RaceInput = { throttle: 1, brake: 0, steer: i % 240 < 120 ? 0.2 : -0.2, handbrake: false };
    stepRace(a, input);
    stepRace(b, input);
  }
  assert.deepEqual(snapshotRace(a), snapshotRace(b));
  assert.equal(a.time, 600 * FIXED_DT);

  // snapshots are read-only and detached
  const snap = snapshotRace(a);
  assert.ok(Object.isFrozen(snap) && Object.isFrozen(snap.racers[0]) && Object.isFrozen(snap.racers[0].pose) && Object.isFrozen(snap.events));
  const before = JSON.stringify(snap);
  try {
    (snap.racers[0].pose as { x: number }).x = 999;
  } catch {
    // strict-mode modules throw on frozen writes; either way the value must not change
  }
  assert.equal(snap.racers[0].pose.x, JSON.parse(before).racers[0].pose.x);
  stepRace(a, IDLE);
  const after = snapshotRace(a);
  assert.notEqual(after.time, snap.time);
  assert.equal(snap.time, 600 * FIXED_DT);
  assert.equal(JSON.stringify(snap), before);
});

test("resetPlayer restores the last valid checkpoint without advancing progress", () => {
  const race = createRace();
  for (let i = 0; i < 900; i++) stepRace(race, { throttle: 1, brake: 0, steer: 0, handbrake: false });
  const before = snapshotRace(race).racers[0];
  // full throttle up the dock straight: start line (checkpoint 0) and checkpoint 1 are passed,
  // so the last validated checkpoint is checkpoint 1; crossing the line at the start does not complete a lap
  assert.equal(before.race.lapsCompleted, 0);
  assert.equal(before.race.lap, 1);
  assert.equal(before.race.nextCheckpoint, 2);
  assert.ok(before.track.s > HARBOR.checkpoints[1].s + 1, "player is past checkpoint 1");
  resetPlayer(race);
  const after = snapshotRace(race).racers[0];
  assert.equal(after.race.lapsCompleted, before.race.lapsCompleted);
  assert.equal(after.race.lap, before.race.lap);
  assert.equal(after.race.nextCheckpoint, before.race.nextCheckpoint);
  assert.ok(Math.abs(after.track.s - HARBOR.checkpoints[1].s) < 0.01, "restored to the last validated checkpoint");
  assert.ok(after.track.s < before.track.s, "restore does not advance");
  assert.equal(after.velocity.speed, 0);
  assert.ok(after.race.place >= 1);
  // position on the track and facing along the tangent
  const sample = courseSampleAt(HARBOR, after.track.s);
  const heading = Math.atan2(Math.sin(after.pose.yaw), Math.cos(after.pose.yaw));
  const tangentYaw = Math.atan2(sample.tx, sample.tz);
  assert.ok(Math.abs(heading - tangentYaw) < 0.01);
  assert.ok(Math.abs(after.pose.x - sample.x) < 10 && Math.abs(after.pose.z - sample.z) < 10);
});
