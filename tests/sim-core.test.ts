import test from "node:test";
import assert from "node:assert/strict";
import {
  FIXED_DT,
  HARBOR,
  HERO_CAR,
  createRace,
  courseSampleAt,
  snapshotRace,
  stepRace,
  type CarSpec,
  type RaceInput,
  type RaceState,
  type RacerSnapshot,
} from "../src/sim/index.ts";

const IDLE: RaceInput = { throttle: 0, brake: 0, steer: 0, handbrake: false };
const stepsFor = (seconds: number): number => Math.round(seconds / FIXED_DT);
const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

function soloRace(lapCount = 3): RaceState {
  return createRace(HARBOR, HERO_CAR, lapCount, { racerCount: 1 });
}

/** Drive the player car, returning a read-only snapshot for every input decision (like a keyboard e2e would). */
function drive(race: RaceState, steps: number, input: (time: number, player: RacerSnapshot) => RaceInput): RacerSnapshot {
  for (let i = 0; i < steps; i++) stepRace(race, input(race.time, snapshotRace(race).player));
  return snapshotRace(race).player;
}

/**
 * Pure-pursuit test driver along the centreline, computed only from the read-only snapshot.
 * `handbrake`/`bias` let a scenario flick the car into a drift inside the drift bend.
 */
function pursue(player: RacerSnapshot, handbrake: boolean, bias: number): RaceInput {
  const v = Math.max(0, player.velocity.forward);
  const look = 8 + 0.75 * v;
  const target = courseSampleAt(HARBOR, player.track.s + look);
  const dx = target.x - player.pose.x;
  const dz = target.z - player.pose.z;
  const xr = dx * Math.cos(player.pose.yaw) - dz * Math.sin(player.pose.yaw);
  const zf = dx * Math.sin(player.pose.yaw) + dz * Math.cos(player.pose.yaw);
  const alpha = Math.atan2(xr, Math.max(zf, 0.5));
  const dist = Math.max(1, Math.hypot(xr, zf));
  const steerAngle = Math.atan(2.5 * ((2 * Math.sin(alpha)) / dist));
  const limit = HERO_CAR.steerMaxLow + (HERO_CAR.steerMaxHigh - HERO_CAR.steerMaxLow) * Math.min(1, v / HERO_CAR.steerSpeedRef);
  const steer = clamp(steerAngle / limit + (handbrake ? bias : 0), -1, 1);
  // lift/brake on the dock straight so the test driver enters the bend at a sane speed
  const brake = player.track.s > 95 && player.track.s < 112 && player.velocity.forward > 22 ? 0.35 : 0;
  return { throttle: brake > 0 ? 0 : 1, brake, steer, handbrake };
}

// ---------------------------------------------------------------------------

test("acceleration, braking to a stop, then reverse", () => {
  const race = soloRace();
  const start = snapshotRace(race).player;

  const fast = drive(race, stepsFor(6.5), () => ({ ...IDLE, throttle: 1 }));
  assert.ok(fast.velocity.speed > 22, `speed after 6.5s: ${fast.velocity.speed}`);
  assert.ok(fast.velocity.forward > 22);
  assert.ok(fast.track.s > 80, `distance: s=${fast.track.s}`);
  assert.ok(Math.abs(fast.pose.yaw) < 0.02, "goes straight with no steering");
  assert.ok(Math.abs(fast.pose.x - start.pose.x) < 0.05, "stays in its lane");
  assert.ok(fast.race.lapsCompleted === 0 && fast.race.lap === 1, "crossing the line starts lap 1, it is not a completed lap");
  assert.equal(fast.track.s < HARBOR.length - 40, true);

  // brake: must slow to a stop without rolling backwards, then the same pedal reverses
  let stoppedAt = -1;
  let minForwardWhileBraking = Infinity;
  for (let i = 0; i < stepsFor(5); i++) {
    stepRace(race, { ...IDLE, brake: 1 });
    const p = snapshotRace(race).player;
    if (stoppedAt < 0) {
      minForwardWhileBraking = Math.min(minForwardWhileBraking, p.velocity.forward);
      if (p.velocity.speed < 0.25 && p.velocity.forward >= 0) stoppedAt = i;
    }
    if (stoppedAt >= 0 && i === stoppedAt + stepsFor(1.5)) break;
  }
  assert.ok(stoppedAt > 0 && stoppedAt < stepsFor(4), `stopped after ${stoppedAt * FIXED_DT}s`);
  assert.ok(minForwardWhileBraking >= -0.05, `did not roll backwards while stopping: ${minForwardWhileBraking}`);
  const reversing = snapshotRace(race).player;
  assert.ok(reversing.velocity.forward < -2, `reverse speed ${reversing.velocity.forward}`);
  assert.ok(reversing.pose.z < fast.pose.z + 40, "moved");
  const before = snapshotRace(race).player;
  stepRace(race, { ...IDLE, brake: 1 });
  const after = snapshotRace(race).player;
  const dz = after.pose.z - before.pose.z;
  assert.ok(dz < 0, `reversing moves toward -z at yaw 0 (dz=${dz})`);
  assert.equal(after.track.lateral > -10, true);
});

test("steering sign, speed-sensitive steering and low-speed stability", () => {
  // +steer turns toward +x at yaw 0 (right of travel) and the wheel angle is large at low speed
  const low = soloRace();
  let maxLowSteer = 0;
  const lowEnd = drive(low, stepsFor(1.5), (_time, p) => {
    maxLowSteer = Math.max(maxLowSteer, Math.abs(p.steer));
    return { ...IDLE, throttle: 0.5, steer: 1 };
  });
  assert.ok(lowEnd.pose.yaw > 0.2, `yaw ${lowEnd.pose.yaw}`);
  assert.ok(lowEnd.track.lateral > snapshotRace(soloRace()).player.track.lateral + 0.5, "moved toward +x (right)");
  assert.ok(maxLowSteer > 0.4, `low-speed wheel angle ${maxLowSteer}`);

  // at speed the same input gives a smaller wheel angle
  const high = soloRace();
  drive(high, stepsFor(6.5), () => ({ ...IDLE, throttle: 1 }));
  let maxHighSteer = 0;
  const highEnd = drive(high, stepsFor(0.4), (_time, p) => {
    maxHighSteer = Math.max(maxHighSteer, Math.abs(p.steer));
    return { ...IDLE, throttle: 1, steer: 1 };
  });
  assert.ok(highEnd.velocity.speed > 20);
  assert.ok(maxHighSteer < maxLowSteer * 0.75, `high ${maxHighSteer} vs low ${maxLowSteer}`);
  assert.ok(maxHighSteer < 0.35, `high-speed wheel angle ${maxHighSteer}`);
  // and it turns the same way: yaw increases, lateral moves right
  assert.ok(highEnd.pose.yaw > 0.02 && highEnd.track.lateral > -2.1, "steers right at speed");

  // a parked car with full lock stays parked (no jitter, no creep, no yaw)
  const parked = soloRace();
  const before = snapshotRace(parked).player;
  const after = drive(parked, stepsFor(2), () => ({ ...IDLE, steer: 1 }));
  assert.ok(after.velocity.speed < 0.01, `parked speed ${after.velocity.speed}`);
  assert.ok(Math.abs(after.pose.x - before.pose.x) < 0.01 && Math.abs(after.pose.z - before.pose.z) < 0.01);
  assert.ok(Math.abs(after.pose.yaw) < 0.005, `parked yaw ${after.pose.yaw}`);
});

test("handbrake drift peaks in controlled slip and countersteer recovers forward speed", () => {
  // reference: grip-only straight-line run
  const grip = soloRace();
  let gripPeakSlip = 0;
  drive(grip, stepsFor(6.5), (_time, p) => {
    gripPeakSlip = Math.max(gripPeakSlip, Math.abs(p.slip));
    return { ...IDLE, throttle: 1 };
  });
  const gripEnd = snapshotRace(grip).player;
  assert.ok(gripPeakSlip < 0.02, `grip slip ${gripPeakSlip}`);
  assert.ok(gripEnd.velocity.speed > 23, `grip speed ${gripEnd.velocity.speed}`);

  // drift: 5s throttle, 0.35s handbrake + steer right at ~20 m/s, then countersteer from the slip angle
  const race = soloRace();
  let peakSlip = 0;
  let recoveredAt = -1;
  let hadPeak = false;
  const walls: string[] = [];
  const endTime = 5.0 + 0.35 + 1.15;
  for (let i = 0; i < stepsFor(endTime); i++) {
    const p = snapshotRace(race).player;
    let input: RaceInput;
    if (race.time < 5.0) input = { ...IDLE, throttle: 1 };
    else if (race.time < 5.35) input = { ...IDLE, steer: 0.5, handbrake: true };
    else if (Math.abs(p.slip) > 0.05) input = { ...IDLE, throttle: 0.5, steer: clamp(3.2 * p.slip, -1, 1) };
    else input = { ...IDLE, throttle: 1 };
    stepRace(race, input);
    const q = snapshotRace(race).player;
    if (race.time >= 5.0) peakSlip = Math.max(peakSlip, Math.abs(q.slip));
    if (peakSlip > 0.25) hadPeak = true;
    if (hadPeak && recoveredAt < 0 && Math.abs(q.slip) < 0.06 && race.time > 5.5) recoveredAt = race.time;
    for (const e of race.events) if (e.type === "wall") walls.push(e.type);
  }
  const end = snapshotRace(race).player;
  assert.ok(peakSlip > 0.25 && peakSlip < 0.8, `drift slip peak ${peakSlip}`);
  assert.ok(hadPeak, "car really slid sideways");
  assert.ok(recoveredAt > 5.35 && recoveredAt < 6.25, `recovered at ${recoveredAt}`);
  assert.ok(Math.abs(end.slip) < 0.06, `end slip ${end.slip}`);
  assert.ok(end.velocity.forward > 17, `recovered forward speed ${end.velocity.forward}`);
  assert.equal(walls.length, 0, "no wall contact during the drift and recovery");
  assert.equal(end.collision.wall, 0);
  // drifting costs speed relative to pure grip on the same straight
  assert.ok(end.velocity.speed < gripEnd.velocity.speed, "grip driving keeps more speed than drifting on a straight");
});

test("hard braking in a turn spends the shared tyre grip: less spare lateral grip, sane decel, no spin", () => {
  // Two identical runs: accelerate to speed, establish the same initial turn, then either
  // coast or brake hard through the same steering input. Real keyboard/touch input only.
  const scenario = (brake: number) => {
    const race = soloRace();
    for (let i = 0; i < stepsFor(4.5); i++) stepRace(race, { ...IDLE, throttle: 1 });
    for (let i = 0; i < stepsFor(0.25); i++) stepRace(race, { ...IDLE, throttle: 0.5, steer: 0.5 });
    const start = snapshotRace(race).player;
    let maxSlip = 0;
    let minForward = Infinity;
    let lateralAccelSum = 0;
    let sampleCount = 0;
    let walls = 0;
    const window = 0.35;
    for (let i = 0; i < stepsFor(window); i++) {
      const before = snapshotRace(race).player;
      stepRace(race, { ...IDLE, steer: 0.5, brake });
      const p = snapshotRace(race).player;
      // Body-frame lateral acceleration from the read-only snapshot: dvLat/dt + vLong * yawRate.
      lateralAccelSum += (p.velocity.lateral - before.velocity.lateral) / FIXED_DT + before.velocity.forward * before.velocity.yawRate;
      sampleCount++;
      maxSlip = Math.max(maxSlip, Math.abs(p.slip));
      minForward = Math.min(minForward, p.velocity.forward);
      for (const e of race.events) if (e.type === "wall") walls++;
    }
    const end = snapshotRace(race).player;
    const dyaw = Math.atan2(Math.sin(end.pose.yaw - start.pose.yaw), Math.cos(end.pose.yaw - start.pose.yaw));
    const speedDecel = (start.velocity.speed - end.velocity.speed) / window;
    return {
      start,
      end,
      dyaw,
      speedDecel,
      lateralAccel: lateralAccelSum / sampleCount,
      lateralMove: end.track.lateral - start.track.lateral,
      maxSlip,
      minForward,
      walls,
    };
  };
  const coast = scenario(0);
  const braking = scenario(1);

  assert.ok(coast.start.velocity.speed > 17, `shared initial speed ${coast.start.velocity.speed}`);
  assert.equal(coast.dyaw > 0.15, true, `coast reference really turns in: ${coast.dyaw}`);
  assert.equal(coast.walls, 0);
  assert.equal(braking.walls, 0);

  // The braking car still turns the same way, but tyre grip spent on braking is no longer
  // available for cornering: less lateral acceleration and less lateral movement into the turn.
  assert.ok(braking.dyaw > 0, `still turns right while braking: ${braking.dyaw}`);
  assert.ok(
    braking.lateralAccel > 0 && braking.lateralAccel < coast.lateralAccel * 0.85,
    `hard braking must cut spare lateral grip: braking aLat ${braking.lateralAccel.toFixed(2)} vs coast ${coast.lateralAccel.toFixed(2)}`,
  );
  assert.ok(
    braking.lateralMove > 0 && braking.lateralMove < coast.lateralMove * 0.95,
    `hard braking covers less lateral ground: ${braking.lateralMove.toFixed(2)} vs coast ${coast.lateralMove.toFixed(2)}`,
  );

  // Sane longitudinal deceleration: clearly braking, bounded by the tyre grip budget.
  const maxDecel = HERO_CAR.tireGrip * 9.81 * 1.05;
  assert.ok(braking.speedDecel > 4, `brakes decelerate: ${braking.speedDecel.toFixed(2)} m/s^2`);
  assert.ok(
    braking.speedDecel < maxDecel,
    `deceleration respects tyre grip (${braking.speedDecel.toFixed(2)} < ${maxDecel.toFixed(2)} m/s^2)`,
  );

  // No spin, no unintended stop or reverse while braking hard from speed.
  assert.ok(braking.maxSlip < 0.35, `no spin under trail braking: max slip ${braking.maxSlip.toFixed(3)}`);
  assert.ok(Math.abs(braking.end.velocity.yawRate) < 1.8, `yaw rate stays controlled: ${braking.end.velocity.yawRate}`);
  assert.ok(braking.minForward > 5, `keeps rolling forward during the braking window: ${braking.minForward}`);
  assert.ok(braking.end.velocity.forward > 5, `no stop/reverse from braking at speed: ${braking.end.velocity.forward}`);
});

test("front/rear brake allocation uses the per-axle grip budget (all-rear locks short of front-biased)", () => {
  const stopDistanceSpeed = (car: CarSpec) => {
    const race = createRace(HARBOR, car, 1, { racerCount: 1 });
    for (let i = 0; i < stepsFor(4.5); i++) stepRace(race, { ...IDLE, throttle: 1 });
    const start = snapshotRace(race).player;
    let minForward = start.velocity.forward;
    for (let i = 0; i < stepsFor(0.4); i++) {
      stepRace(race, { ...IDLE, brake: 1 });
      minForward = Math.min(minForward, snapshotRace(race).player.velocity.forward);
    }
    const end = snapshotRace(race).player;
    return { decel: (start.velocity.forward - end.velocity.forward) / 0.4, minForward };
  };
  const frontBiased = stopDistanceSpeed(HERO_CAR);
  const rearOnly = stopDistanceSpeed({ ...HERO_CAR, name: "Rear-bias probe", frontBrakeBias: 0 });
  const frontOnly = stopDistanceSpeed({ ...HERO_CAR, name: "Front-bias probe", frontBrakeBias: 1 });
  // With forward load transfer the rear axle has less normal load available; putting all braking on the
  // front uses the loaded axle, while all-rear braking saturates the unloaded rear budget earlier.
  assert.ok(frontBiased.decel > 4 && frontBiased.decel < HERO_CAR.tireGrip * 9.81 * 1.05);
  assert.ok(
    frontOnly.decel > rearOnly.decel * 1.2,
    `front-only decel ${frontOnly.decel.toFixed(2)} should exceed all-rear ${rearOnly.decel.toFixed(2)}`,
  );
  assert.ok(frontBiased.minForward > 0, "braking at speed does not reverse the car");
  // Physics for HERO_CAR (bias 0.62, 12.5 kN brakes, mu 1.25, h/L = 0.2): at ~1 g the unloaded rear axle's
  // grip budget is only ~3.6 kN, so all-rear braking is capped near ~4.5-5 m/s^2 while the 62/38 split
  // reaches ~10 m/s^2. Expected ratio ~2; 1.4 leaves a wide margin.
  assert.ok(
    frontBiased.decel > rearOnly.decel * 1.4,
    `front-biased decel ${frontBiased.decel.toFixed(2)} should clearly beat all-rear ${rearOnly.decel.toFixed(2)}`,
  );
  assert.ok(
    frontBiased.decel > frontOnly.decel * 0.85,
    `front-biased decel ${frontBiased.decel.toFixed(2)} should be near front-only ${frontOnly.decel.toFixed(2)}`,
  );
});

test("front-axle drive force is rotated by the steer angle into the body frame (mirror-symmetric)", () => {
  // From rest the front lateral tyre force is scaled to zero, so the only front force is the drive share
  // along the steered wheel heading. Its body-frame lateral component fx*sin(steer) must push and yaw the
  // car toward the steer side; the pre-R16 code dropped that term, leaving vLat and yawRate at exactly 0.
  const oneStep = (steer: number) => {
    const race = soloRace();
    stepRace(race, { ...IDLE, throttle: 1, steer });
    return snapshotRace(race).player.velocity;
  };
  const right = oneStep(1);
  const left = oneStep(-1);
  // measured R16: vLat ≈ 7.1e-4 m/s after one step; the buggy frame gave exactly 0
  assert.ok(right.lateral > 2e-4, `right steer pushes the car right: vLat ${right.lateral}`);
  assert.ok(right.yawRate > 1e-4, `right steer yaws right: yawRate ${right.yawRate}`);
  assert.ok(left.lateral < -2e-4, `left steer pushes the car left: vLat ${left.lateral}`);
  assert.ok(left.yawRate < -1e-4, `left steer yaws left: yawRate ${left.yawRate}`);
  assert.ok(Math.abs(left.lateral + right.lateral) < 1e-9, "lateral response mirrors left/right");
  assert.ok(Math.abs(left.yawRate + right.yawRate) < 1e-9, "yaw response mirrors left/right");
  assert.ok(Math.abs(left.forward - right.forward) < 1e-9, "longitudinal response is identical left/right");
});

test("rail impact clearly loses speed and reports a collision signal", () => {
  const race = soloRace();
  const before = drive(race, stepsFor(5), () => ({ ...IDLE, throttle: 1 }));
  assert.ok(before.velocity.speed > 19);
  let impactSpeed = 0;
  let impulse = 0;
  let signal = 0;
  for (let i = 0; i < stepsFor(2.5); i++) {
    stepRace(race, { ...IDLE, throttle: 1, steer: 1 });
    const p = snapshotRace(race).player;
    for (const e of race.events) {
      if (e.type === "wall") {
        impulse = e.impulse;
        signal = p.collision.wall;
        impactSpeed = p.velocity.speed;
      }
    }
    if (impulse > 0 && i > 0 && i % 18 === 0) break;
  }
  assert.ok(impulse > 1.5, `wall impulse ${impulse}`);
  assert.ok(signal > 0.1, `collision.wall signal ${signal}`);
  const after = drive(race, stepsFor(0.15), () => ({ ...IDLE, throttle: 1, steer: 1 }));
  assert.ok(after.velocity.speed < before.velocity.speed * 0.75, `speed ${before.velocity.speed.toFixed(1)} -> ${after.velocity.speed.toFixed(1)}`);
  assert.ok(after.velocity.speed < impactSpeed, "speed after impact is below the impact speed");
  // still inside the rails
  const sample = courseSampleAt(HARBOR, after.track.s);
  assert.ok(Math.abs(after.track.lateral) <= sample.halfWidth - HERO_CAR.halfWidth + 0.02, `lateral ${after.track.lateral}`);
  // the signal decays in later steps
  const later = drive(race, stepsFor(0.6), () => IDLE);
  assert.ok(later.collision.wall < after.collision.wall, "collision signal decays");
});

// ---------------------------------------------------------------------------
// Slingshot drift-boost state machine on the HARBOR drift bend (s 118..220)
// ---------------------------------------------------------------------------

interface SlingshotRun {
  events: string[];
  maxBoost: number;
  maxCharge: number;
  peakSlip: number;
  walls: number;
  final: RacerSnapshot;
}

function runSlingshot(scenario: "success" | "spin" | "wall"): SlingshotRun {
  const race = soloRace(1);
  const events: string[] = [];
  let maxBoost = 0;
  let maxCharge = 0;
  let peakSlip = 0;
  let walls = 0;
  let failedAt = -1;
  for (let i = 0; i < stepsFor(40); i++) {
    const p = snapshotRace(race).player;
    const s = p.track.s;
    let input: RaceInput;
    if (scenario === "success") {
      input = pursue(p, s >= 124 && s < 132, 0.15);
    } else if (scenario === "spin") {
      input = pursue(p, s >= 118 && s < 132, 0.5);
    } else {
      // charge a drift first, then yank left into the inner rail while still charging
      // (R16: with the front drive force now rotated through the steer angle, full lock at full throttle
      // spins the car before it reaches the rail (events start,fail:spin,wall), so the yank uses 0.6 lock.)
      input = s >= 150 && s < 190 ? { ...IDLE, throttle: 1, steer: -0.6 } : pursue(p, s >= 124 && s < 132, 0.25);
    }
    stepRace(race, input);
    const q = snapshotRace(race).player;
    maxBoost = Math.max(maxBoost, q.boost.time);
    maxCharge = Math.max(maxCharge, q.boost.charge);
    if (q.track.s >= 118 && q.track.s < 220) peakSlip = Math.max(peakSlip, Math.abs(q.slip));
    for (const e of race.events) {
      if (e.racer !== 0) continue;
      if (e.type === "wall") {
        walls++;
        events.push("wall");
      } else if (e.type === "slingshotStart") events.push("start");
      else if (e.type === "slingshotAward") events.push(`award:${e.boostTime.toFixed(3)}:${e.charge.toFixed(3)}`);
      else if (e.type === "slingshotFail") {
        events.push(`fail:${e.reason}`);
        if (failedAt < 0) failedAt = i;
      }
    }
    if (q.race.finished) break;
    if (scenario === "wall" && failedAt >= 0 && i > failedAt + stepsFor(1)) break;
    // run past the zone exit until the boost window has fully elapsed (or the lap ends)
    if (scenario !== "wall" && q.race.lap === 1 && q.track.s > 235 && q.track.s < 600 && !q.boost.active) break;
  }
  return { events, maxBoost, maxCharge, peakSlip, walls, final: snapshotRace(race).player };
}

test("Slingshot: controlled drift straightened by the bend exit awards one capped boost", () => {
  const run = runSlingshot("success");
  const startIdx = run.events.indexOf("start");
  const awardIdx = run.events.findIndex((e) => e.startsWith("award:"));
  assert.ok(startIdx >= 0, `charging event: ${run.events.join(",")}`);
  assert.ok(awardIdx > startIdx, `award after charge: ${run.events.join(",")}`);
  assert.equal(run.events.filter((e) => e.startsWith("award:")).length, 1, "exactly one award per zone pass");
  assert.ok(!run.events.some((e) => e.startsWith("fail:")), `no failure: ${run.events.join(",")}`);
  assert.equal(run.walls, 0, "clean drift, no wall contact");
  assert.ok(run.peakSlip >= 0.2 && run.peakSlip <= 0.55, `controlled slip in the zone: ${run.peakSlip}`);
  const [, boostTime, charge] = run.events[awardIdx].split(":");
  assert.ok(Number(charge) >= HARBOR.zones[0].minCharge, `charge ${charge}`);
  assert.ok(Number(charge) <= 1);
  assert.ok(Number(boostTime) > HARBOR.zones[0].boostMinSeconds && Number(boostTime) <= HARBOR.zones[0].boostMaxSeconds, `boost ${boostTime}`);
  assert.ok(run.maxBoost <= HARBOR.zones[0].boostMaxSeconds + 1e-9, `boost capped at ${HARBOR.zones[0].boostMaxSeconds}s: ${run.maxBoost}`);
  assert.ok(run.maxBoost > 0.8, `boost was actually awarded: ${run.maxBoost}`);
  assert.ok(run.maxCharge >= HARBOR.zones[0].minCharge, `max charge ${run.maxCharge}`);
  // after the exit and boost window the state returns to inactive (no boost left over)
  assert.equal(run.final.boost.active, false);
  assert.equal(run.final.boost.slingshot, "inactive");
  // boost flag is only true while time remains
  assert.equal(run.final.boost.time, 0);
});

test("Slingshot: a spin or a wall hit kills the attempt, awards nothing and cannot be re-armed that lap", () => {
  const spin = runSlingshot("spin");
  assert.deepEqual(spin.events.slice(0, 2), ["start", "fail:spin"], `spin events: ${spin.events.join(",")}`);
  assert.ok(!spin.events.some((e) => e.startsWith("award:")), "no boost after a spin");
  assert.equal(spin.maxBoost, 0);
  assert.ok(spin.peakSlip > HARBOR.zones[0].spinSlip, `spun past ${HARBOR.zones[0].spinSlip} rad: ${spin.peakSlip}`);
  assert.equal(spin.events.filter((e) => e === "start").length, 1, "no second attempt in the same lap");

  const wall = runSlingshot("wall");
  const failIdx = wall.events.findIndex((e) => e === "fail:wall");
  assert.ok(wall.events.includes("start"), `wall events: ${wall.events.join(",")}`);
  assert.ok(wall.walls >= 1 && failIdx > 0, `wall hit reported: ${wall.events.join(",")}`);
  assert.ok(wall.events.indexOf("wall") < failIdx, "rail impact precedes the failed attempt");
  assert.ok(!wall.events.some((e) => e.startsWith("award:")), "no boost after a wall hit");
  assert.equal(wall.maxBoost, 0);
  assert.ok(wall.maxCharge > 0.05, `charge was being built before the wall: ${wall.maxCharge}`);
  assert.equal(wall.final.boost.slingshot, "failed");
  assert.equal(wall.events.filter((e) => e === "start").length, 1, "no re-arm after a wall hit");
});

test("grip driving is viable: AI completes a clean lap with no Slingshot attempt", () => {
  const race = createRace(HARBOR, HERO_CAR, 1, { aiPlayer: true, racerCount: 1 });
  let slingshotEvents = 0;
  let wallEvents = 0;
  for (let i = 0; i < stepsFor(90) && !race.finished; i++) {
    stepRace(race, IDLE);
    for (const e of race.events) {
      if (e.type === "slingshotStart" || e.type === "slingshotAward" || e.type === "slingshotFail") slingshotEvents++;
      if (e.type === "wall") wallEvents++;
    }
  }
  const end = snapshotRace(race).player;
  assert.equal(end.race.finished, true, "AI finished the lap on grip alone");
  assert.ok(end.race.finishTime !== null && end.race.finishTime > 30 && end.race.finishTime < 55, `lap time ${end.race.finishTime}`);
  assert.equal(wallEvents, 0, "no wall contact");
  assert.equal(slingshotEvents, 0, "clean grip driving neither charges nor fails the Slingshot");
  assert.equal(end.boost.active, false);
});

// ---------------------------------------------------------------------------

test("AI completes a 3-lap race: ordered laps, finish order, places", () => {
  const race = createRace(HARBOR, HERO_CAR, 3, { aiPlayer: true });
  const racerCount = race.racers.length;
  assert.ok(racerCount >= 4, "full grid");
  const lapEvents = new Map<number, { lap: number; lapTime: number; totalTime: number }[]>();
  const finishEvents = new Map<number, { place: number; time: number }>();
  let steps = 0;
  const maxSteps = stepsFor(220);
  while (!race.complete && steps < maxSteps) {
    stepRace(race, IDLE);
    steps++;
    for (const e of race.events) {
      if (e.type === "lap") {
        const list = lapEvents.get(e.racer) ?? [];
        list.push({ lap: e.lap, lapTime: e.lapTime, totalTime: e.totalTime });
        lapEvents.set(e.racer, list);
      } else if (e.type === "finish") {
        finishEvents.set(e.racer, { place: e.place, time: e.time });
      }
    }
  }
  assert.equal(race.complete, true, `race finished within budget (t=${race.time.toFixed(1)}s)`);
  assert.ok(steps < maxSteps);
  assert.ok(Math.abs(race.time - race.step * FIXED_DT) < 1e-9, "simulation time is exactly step * FIXED_DT");
  assert.equal(race.finishOrder.length, racerCount);
  assert.equal(new Set(race.finishOrder).size, racerCount, "every racer finishes once");
  const snap = snapshotRace(race);
  const places = snap.racers.map((r) => r.race.place).sort((a, b) => a - b);
  assert.deepEqual(places, Array.from({ length: racerCount }, (_, i) => i + 1));

  // finish order matches finish times and places
  let prevTime = -Infinity;
  race.finishOrder.forEach((index, order) => {
    const r = snap.racers[index];
    assert.equal(r.race.finished, true);
    assert.equal(r.race.lapsCompleted, 3);
    assert.equal(r.race.place, order + 1);
    assert.ok(r.race.finishTime !== null && r.race.finishTime > prevTime, "finish times strictly increase in finish order");
    prevTime = r.race.finishTime!;
    const fin = finishEvents.get(index);
    assert.ok(fin && fin.place === order + 1 && Math.abs(fin.time - r.race.finishTime!) < 1e-9);
  });

  // each racer ran 3 ordered laps with credible lap times
  for (const r of snap.racers) {
    const laps = lapEvents.get(r.index) ?? [];
    assert.deepEqual(laps.map((l) => l.lap), [1, 2], `lap events for racer ${r.index}`);
    for (let k = 0; k < laps.length; k++) {
      const l = laps[k];
      assert.ok(l.lapTime > 25 && l.lapTime < 65, `lap ${l.lap} time ${l.lapTime.toFixed(1)} for racer ${r.index}`);
      assert.ok(l.totalTime > l.lapTime, "lap finishes after the lap time (grid run excluded)");
      if (k > 0) assert.ok(Math.abs(l.totalTime - laps[k - 1].totalTime - l.lapTime) < 1e-6, "later lap times add up");
    }
    const finalLap = r.race.finishTime! - laps[laps.length - 1].totalTime;
    assert.ok(finalLap > 25 && finalLap < 65, `final lap ${finalLap.toFixed(1)} for racer ${r.index}`);
    assert.ok(finalLap > 0);
  }
});

test("AI race is deterministic and produces overtakes", () => {
  function runOneLap() {
    const race = createRace(HARBOR, HERO_CAR, 1, { aiPlayer: true });
    let placeChanges = 0;
    let lastPlaces = race.racers.map((r) => r.place);
    let steps = 0;
    while (!race.complete && steps < stepsFor(100)) {
      for (let i = 0; i < 24 && !race.complete; i++) stepRace(race, IDLE); // sample every 0.2 s
      steps += 24;
      const now = race.racers.map((r) => r.place);
      for (let i = 0; i < now.length; i++) if (now[i] !== lastPlaces[i]) placeChanges++;
      lastPlaces = now;
    }
    return { race, placeChanges };
  }
  const a = runOneLap();
  const b = runOneLap();
  assert.equal(a.race.complete, true);
  assert.equal(b.race.complete, true);
  assert.deepEqual(snapshotRace(a.race), snapshotRace(b.race), "identical inputs -> identical race");
  assert.ok(a.placeChanges > 0, "places changed during the race (an overtake happened)");
  // the grid order is not the finishing order in a competitive field
  const gridOrder = a.race.finishOrder.slice().sort((x, y) => x - y);
  assert.notDeepEqual(a.race.finishOrder, gridOrder, "finishing order differs from grid order");
});
