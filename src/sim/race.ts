// Race model: fixed-step vehicle physics, collisions, checkpoints/laps, AI drivers and the
// Slingshot drift-boost state machine. Renderer-agnostic, deterministic, SI units.

import {
  HARBOR,
  arcDelta,
  courseSampleAt,
  mod,
  projectOnCourse,
  type Course,
  type DriftZone,
} from "./course.ts";
import { HERO_CAR, type CarSpec } from "./car.ts";

/** Single fixed simulation step, seconds (120 Hz). */
export const FIXED_DT = 1 / 120;

const G = 9.81;
const WALL_MIN_IMPACT = 0.6;
const CAR_EVENT_IMPACT = 0.6;

export interface RaceInput {
  /** 0..1 */
  throttle: number;
  /** 0..1. Brakes while moving forward; drives in reverse once (nearly) stopped. */
  brake: number;
  /** -1..1. + steers toward +x when yaw = 0 (right of travel). */
  steer: number;
  handbrake: boolean;
}

export type SlingshotState = "inactive" | "charging" | "failed" | "rewarded";

export interface SlingshotRuntime {
  state: SlingshotState;
  /** Zone currently being attempted / blocked, -1 when none. */
  zoneIndex: number;
  /** 0..1 controlled-slip charge of the current attempt. */
  charge: number;
  /** Value of `lapsCompleted` at which the last attempt was armed (blocks re-arming the same lap). */
  armLap: number;
  /** True once the current arm has accumulated real drift charge (quiet zone entries do not emit events). */
  attempted: boolean;
  /** Seconds of boost remaining. */
  boostTime: number;
  /** Extra forward acceleration while boostTime > 0, m/s^2. */
  boostAccel: number;
}

export interface RacerAIState {
  pace: number;
  shift: number;
  passSide: number;
  lane: number;
  passTimer: number;
  passTarget: number;
  stuckTimer: number;
  reverseTimer: number;
}

export interface RacerState {
  index: number;
  name: string;
  isPlayer: boolean;
  isAI: boolean;
  // pose and body-frame motion
  x: number;
  y: number;
  z: number;
  yaw: number;
  vLong: number;
  vLat: number;
  yawRate: number;
  steer: number;
  speed: number;
  /** Velocity direction relative to the nose, radians (0 = straight, + = sliding toward the right). */
  slip: number;
  ax: number;
  ay: number;
  // track frame
  s: number;
  prevS: number;
  lateral: number;
  trackIndex: number;
  // race progress
  /** Crossing the start line for the first time starts lap 1; it does not complete a lap. */
  started: boolean;
  lap: number;
  lapsCompleted: number;
  nextCheckpoint: number;
  lastCheckpointS: number;
  lastCheckpointLateral: number;
  lastCheckpointIndex: number;
  lapStartTime: number;
  place: number;
  progress: number;
  finished: boolean;
  finishTime: number;
  // applied inputs (last step): steerInput is the -1..1 command, steer is the actual wheel angle (rad)
  throttle: number;
  brake: number;
  steerInput: number;
  handbrake: boolean;
  /** |velocity| at the start of the last physics step (scales low-speed tyre force). */
  speedAbsPrev: number;
  // feedback signals, 0..1, decaying
  collisionWall: number;
  collisionCar: number;
  slingshot: SlingshotRuntime;
  ai: RacerAIState | null;
}

export type RaceEvent =
  | { type: "checkpoint"; racer: number; checkpoint: number; lap: number }
  | { type: "lap"; racer: number; lap: number; lapTime: number; totalTime: number }
  | { type: "finish"; racer: number; place: number; time: number }
  | { type: "wall"; racer: number; impulse: number }
  | { type: "car"; racer: number; other: number; impulse: number }
  | { type: "slingshotStart"; racer: number; zone: string }
  | { type: "slingshotAward"; racer: number; zone: string; boostTime: number; charge: number }
  | { type: "slingshotFail"; racer: number; zone: string; reason: SlingshotFailReason }
  | { type: "reset"; racer: number; checkpoint: number };

export type SlingshotFailReason = "wall" | "spin" | "exit" | "abort" | "blocked";

export interface RaceOptions {
  /** Let the AI drive the player's car (racer 0). Used for attract mode and AI-completion tests. */
  aiPlayer?: boolean;
  /** Number of racers on the grid (capped by grid slots). Default: all grid slots. */
  racerCount?: number;
}

export interface RaceState {
  course: Course;
  car: CarSpec;
  lapCount: number;
  /** Simulation time after the last completed step, seconds. */
  time: number;
  /** Number of completed fixed steps. */
  step: number;
  racers: RacerState[];
  /** Events emitted during the most recent step (or resetPlayer call). */
  events: RaceEvent[];
  /** Racer 0 finished. */
  finished: boolean;
  /** Every racer finished. */
  complete: boolean;
  /** Racer indices in finishing order. */
  finishOrder: number[];
  aiPlayer: boolean;
}

// ---------------------------------------------------------------------------
// snapshots
// ---------------------------------------------------------------------------

export interface RacerSnapshot {
  index: number;
  name: string;
  isPlayer: boolean;
  isAI: boolean;
  pose: { x: number; y: number; z: number; yaw: number };
  velocity: { forward: number; lateral: number; speed: number; yawRate: number };
  steer: number;
  /** Body slip angle in radians (velocity direction relative to heading). */
  slip: number;
  inputs: { throttle: number; brake: number; steer: number; handbrake: boolean };
  track: { s: number; lateral: number };
  race: {
    lap: number;
    lapsCompleted: number;
    lapCount: number;
    nextCheckpoint: number;
    checkpointCount: number;
    place: number;
    progress: number;
    finished: boolean;
    finishTime: number | null;
  };
  boost: {
    active: boolean;
    time: number;
    acceleration: number;
    slingshot: SlingshotState;
    charge: number;
    zone: string | null;
  };
  collision: { wall: number; car: number };
}

export interface RaceSnapshot {
  time: number;
  step: number;
  lapCount: number;
  finished: boolean;
  complete: boolean;
  finishOrder: number[];
  checkpoints: { index: number; s: number; x: number; y: number; z: number }[];
  zones: { id: string; name: string; startS: number; endS: number }[];
  player: RacerSnapshot;
  racers: RacerSnapshot[];
  events: RaceEvent[];
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze((value as Record<string, unknown>)[key]);
  }
  return value;
}

/** Build a frozen, JSON-safe copy of the race. Reading or keeping it never mutates or aliases the live race. */
export function snapshotRace(state: RaceState): RaceSnapshot {
  const course = state.course;
  const zones = course.zones;
  const racers: RacerSnapshot[] = state.racers.map((r) => ({
    index: r.index,
    name: r.name,
    isPlayer: r.isPlayer,
    isAI: r.isAI,
    pose: { x: r.x, y: r.y, z: r.z, yaw: r.yaw },
    velocity: { forward: r.vLong, lateral: r.vLat, speed: r.speed, yawRate: r.yawRate },
    steer: r.steer,
    slip: r.slip,
    inputs: { throttle: r.throttle, brake: r.brake, steer: r.steerInput, handbrake: r.handbrake },
    track: { s: r.s, lateral: r.lateral },
    race: {
      lap: r.lap,
      lapsCompleted: r.lapsCompleted,
      lapCount: state.lapCount,
      nextCheckpoint: r.nextCheckpoint,
      checkpointCount: course.checkpoints.length,
      place: r.place,
      progress: r.progress,
      finished: r.finished,
      finishTime: r.finished ? r.finishTime : null,
    },
    boost: {
      active: r.slingshot.boostTime > 0,
      time: r.slingshot.boostTime,
      acceleration: r.slingshot.boostTime > 0 ? r.slingshot.boostAccel : 0,
      slingshot: r.slingshot.state,
      charge: r.slingshot.charge,
      zone: r.slingshot.zoneIndex >= 0 ? zones[r.slingshot.zoneIndex].id : null,
    },
    collision: { wall: r.collisionWall, car: r.collisionCar },
  }));
  const snap: RaceSnapshot = {
    time: state.time,
    step: state.step,
    lapCount: state.lapCount,
    finished: state.finished,
    complete: state.complete,
    finishOrder: state.finishOrder.slice(),
    checkpoints: course.checkpoints.map((c) => ({ index: c.index, s: c.s, x: c.x, y: c.y, z: c.z })),
    zones: zones.map((z) => ({ id: z.id, name: z.name, startS: z.startS, endS: z.endS })),
    player: racers[0],
    racers,
    events: state.events.map((e) => ({ ...e })),
  };
  return deepFreeze(snap);
}

// ---------------------------------------------------------------------------
// small math helpers
// ---------------------------------------------------------------------------

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

const smoothstep = (t: number): number => {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
};

/** Maximum steering angle at a given forward speed: speed-sensitive steering. */
function steerLimit(car: CarSpec, speed: number): number {
  const f = clamp(Math.abs(speed) / car.steerSpeedRef, 0, 1);
  return car.steerMaxLow + (car.steerMaxHigh - car.steerMaxLow) * f;
}

function racingLineAt(course: Course, s: number): number {
  const L = course.length;
  const N = course.sampleCount;
  const ss = mod(s, L);
  const pos = ss / (L / N);
  const i = Math.floor(pos) % N;
  const t = pos - Math.floor(pos);
  return course.racingLine[i] + (course.racingLine[(i + 1) % N] - course.racingLine[i]) * t;
}

/** Magic-formula lateral tyre curve: progressive build, peak, then gentle falloff past the peak. */
function tireCurve(slip: number, stiffness: number, shape: number): number {
  return Math.sin(shape * Math.atan(stiffness * slip));
}

// ---------------------------------------------------------------------------
// vehicle physics
// ---------------------------------------------------------------------------

interface PhysicsInput {
  throttle: number;
  brake: number;
  steer: number;
  handbrake: boolean;
}

/**
 * Advance one vehicle by one fixed step (semi-implicit Euler).
 * Body frame: +x is forward (vLong), +y is right (vLat), yaw increases turning toward the right.
 * heading = (sin yaw, cos yaw), right = (cos yaw, -sin yaw).
 */
function stepVehicle(r: RacerState, car: CarSpec, input: PhysicsInput, boostAccel: number, dt: number): void {
  const m = car.mass;
  const a = car.cgToFront;
  const b = car.cgToRear;
  const wheelbase = a + b;

  // steering actuator with speed-sensitive limit
  const targetSteer = input.steer * steerLimit(car, r.vLong);
  const maxSteerStep = car.steerRate * dt;
  r.steer += clamp(targetSteer - r.steer, -maxSteerStep, maxSteerStep);

  // --- vertical tyre loads: static distribution + longitudinal weight transfer ---
  const weight = m * G;
  let fzFront = (m * G * b) / wheelbase - (m * r.ax * car.cgHeight) / wheelbase;
  let fzRear = (m * G * a) / wheelbase + (m * r.ax * car.cgHeight) / wheelbase;
  fzFront = Math.max(fzFront, 0.08 * weight);
  fzRear = Math.max(fzRear, 0.08 * weight);

  // lateral load transfer does not change axle load; load sensitivity costs some axle grip
  const latTransfer = (m * r.ay * car.cgHeight) / car.trackWidth;
  const latUse = Math.min(1, Math.abs(latTransfer) / (0.5 * weight));
  const gripFront = 1 - 0.32 * latUse * car.frontRollShare;
  const gripRear = 1 - 0.32 * latUse * (1 - car.frontRollShare);

  // --- slip angles ---
  const vDen = Math.max(Math.abs(r.vLong), 1.5);
  const dir = r.vLong >= 0 ? 1 : -1;
  const slipF = Math.atan2(r.vLat + r.yawRate * a, vDen) - r.steer * dir;
  const slipR = Math.atan2(r.vLat - r.yawRate * b, vDen);

  // past ~43 deg of slip the tyre is fully sliding; grip then bleeds away so spins end in a slide
  const fade = (slip: number): number => 1 - 0.55 * smoothstep((Math.abs(slip) - 0.75) / 0.75);
  const peakF = car.tireGrip * fzFront * gripFront * fade(slipF);
  const peakR = car.tireGrip * fzRear * gripRear * fade(slipR) * (input.handbrake ? car.handbrakeGrip : 1);

  // lateral tyre forces oppose slip; scaled to zero at standstill so a parked car does not creep
  const forceScale = Math.min(1, r.speedAbsPrev / 2.2);
  let fyF = -peakF * tireCurve(slipF, car.tireStiffness, car.tireShape) * forceScale;
  let fyR = -peakR * tireCurve(slipR, car.tireStiffness, car.tireShape) * forceScale;

  // --- longitudinal requests (tyre forces only; aero/rolling resistance are applied after the grip clamp) ---
  const boosting = boostAccel > 0;
  const topSpeed = car.maxSpeed * (boosting ? 1.12 : 1);
  const taper = Math.max(0, 1 - Math.max(r.vLong, 0) / topSpeed);
  let driveF = 0;
  if (input.throttle > 0) driveF += input.throttle * car.maxEngineForce * taper;
  if (boosting && input.brake < 0.5) driveF += boostAccel * m * taper;
  let brakeF = 0;
  if (input.brake > 0) {
    if (r.vLong > 0.4) {
      brakeF = input.brake * car.maxBrakeForce;
    } else {
      // brake pedal doubles as reverse once the car is (nearly) stopped
      driveF -= input.brake * car.maxReverseForce * Math.max(0, 1 + r.vLong / car.maxReverseSpeed);
    }
  }
  const handbrakeF = input.handbrake && Math.abs(r.vLong) > 0.25 ? car.handbrakeForce * Math.sign(r.vLong) : 0;

  // --- per-axle traction budget (friction circle) ---
  // Brakes are split by frontBrakeBias and the handbrake acts on the rear; drive is shared between the
  // axles by static load share (no drivetrain dynamics). Each axle's combined lateral + longitudinal
  // demand is scaled as one vector into tireGrip * Fz * load grip, using the same transferred loads as
  // the lateral peak above. Scaling both components together is a stable clamp: it never adds lateral
  // force onto a saturated tyre and keeps the demand direction, so longitudinal force spends the
  // axle's spare cornering grip (hard braking cannot stack full braking and full turn-in force).
  const driveFrontShare = b / wheelbase; // static front load share = b / wheelbase
  const budgetF = Math.max(1e-3, car.tireGrip * fzFront * gripFront);
  const budgetR = Math.max(1e-3, car.tireGrip * fzRear * gripRear);
  let fxF = driveF * driveFrontShare - brakeF * car.frontBrakeBias;
  let fxR = driveF * (1 - driveFrontShare) - brakeF * (1 - car.frontBrakeBias) - handbrakeF;
  const magF = Math.hypot(fyF, fxF);
  if (magF > budgetF) {
    const k = budgetF / magF;
    fyF *= k;
    fxF *= k;
  }
  const magR = Math.hypot(fyR, fxR);
  if (magR > budgetR) {
    const k = budgetR / magR;
    fyR *= k;
    fxR *= k;
  }

  const resistF = -car.dragCoeff * r.vLong * Math.abs(r.vLong) - car.rollingResist * r.vLong;
  // Front-axle forces (after the friction-circle clip) are in the steered wheel frame: fx along the wheel
  // heading, fy across it. Rotate both by the steer angle into the body frame (+x forward, +y right,
  // positive steer turns right) before integrating. The rear axle is not steered.
  const cosS = Math.cos(r.steer);
  const sinS = Math.sin(r.steer);
  const fxFBody = fxF * cosS - fyF * sinS;
  const fyFBody = fyF * cosS + fxF * sinS;

  const latF =
    fyFBody +
    fyR -
    car.dragCoeff * 1.2 * r.vLat * Math.abs(r.vLat) -
    car.rollingResist * 0.5 * r.vLat;

  const aLong = (fxFBody + fxR + resistF) / m; // body longitudinal acceleration (no frame term)
  const aLat = latF / m;
  const yawAccel =
    (a * fyFBody - b * fyR) / car.yawInertia - (car.yawDamping * r.yawRate) / car.yawInertia;

  let newVLong = r.vLong + (aLong + r.vLat * r.yawRate) * dt;
  const newVLat = r.vLat + (aLat - r.vLong * r.yawRate) * dt;
  let newYawRate = clamp(r.yawRate + yawAccel * dt, -6, 6);

  // braking/handbrake brings the car to rest instead of pushing it backwards in one step
  if (r.vLong > 0 && newVLong < 0 && input.throttle === 0 && (input.brake > 0 || input.handbrake)) {
    newVLong = 0;
  }

  const yawMid = r.yaw + 0.5 * newYawRate * dt;
  const sinY = Math.sin(yawMid);
  const cosY = Math.cos(yawMid);
  r.x += (newVLong * sinY + newVLat * cosY) * dt;
  r.z += (newVLong * cosY - newVLat * sinY) * dt;
  r.yaw = wrapAngle(r.yaw + newYawRate * dt);
  r.vLong = newVLong;
  r.vLat = newVLat;
  r.yawRate = newYawRate;
  r.ax = aLong;
  r.ay = aLat;
}

// ---------------------------------------------------------------------------
// AI driver
// ---------------------------------------------------------------------------

interface AIProfile {
  pace: number;
  shift: number;
  passSide: number;
}

const AI_PROFILES: AIProfile[] = [
  { pace: 0.965, shift: 0.0, passSide: 1 },
  { pace: 0.94, shift: -0.5, passSide: -1 },
  { pace: 0.985, shift: 0.4, passSide: 1 },
  { pace: 0.92, shift: 0.7, passSide: -1 },
  { pace: 0.9, shift: -0.7, passSide: 1 },
];

function makeAIState(course: Course, index: number, s: number): RacerAIState {
  const profile = AI_PROFILES[index % AI_PROFILES.length];
  return {
    pace: profile.pace,
    shift: profile.shift,
    passSide: profile.passSide,
    lane: clamp(racingLineAt(course, s) + profile.shift, -4, 4),
    passTimer: 0,
    passTarget: 0,
    stuckTimer: 0,
    reverseTimer: 0,
  };
}

/** Decisions an AI driver makes: steering, throttle/brake and lane choice. Pure w.r.t. the race except its own AI state. */
function driveAI(state: RaceState, r: RacerState, dt: number): RaceInput {
  const course = state.course;
  const car = state.car;
  const ai = r.ai!;
  const L = course.length;
  const N = course.sampleCount;
  const ds = L / N;
  const speed = Math.max(0, r.vLong);
  const here = course.samples[Math.floor(mod(r.s, L) / ds) % N];
  const limit = Math.max(0.5, here.halfWidth - car.halfWidth - 0.75);

  // ---- lane choice: cruise on the racing line, pass slower cars on the roomier side ----
  // Finished cars are ghosts, so only active cars count as neighbours.
  const neighbours: { o: RacerState; gap: number; signedGap: number }[] = [];
  for (const o of state.racers) {
    if (o === r || o.finished) continue;
    neighbours.push({ o, gap: mod(o.s - r.s, L), signedGap: arcDelta(course, r.s, o.s) });
  }
  let ahead: RacerState | null = null;
  let aheadGap = Infinity;
  for (const n of neighbours) {
    if (n.gap > 0.5 && n.gap < 26 && n.gap < aheadGap && Math.abs(n.o.lateral - ai.lane) < 2.35) {
      ahead = n.o;
      aheadGap = n.gap;
    }
  }
  if (ai.passTimer > 0) {
    ai.passTimer -= dt;
    if (ahead === null) ai.passTimer = 0;
  }
  if (ahead !== null && ai.passTimer <= 0 && !r.finished) {
    const aheadSample = course.samples[Math.floor(mod(r.s + 10, L) / ds) % N];
    const passLimit = Math.max(0.5, aheadSample.halfWidth - car.halfWidth - 0.75);
    const rightRoom = passLimit - (ahead.lateral + 2.9);
    const leftRoom = ahead.lateral - 2.9 + passLimit;
    let side = 0;
    if (rightRoom >= 0.25 && leftRoom >= 0.25) {
      side = ai.passSide > 0 ? (rightRoom >= leftRoom - 0.4 ? 1 : -1) : leftRoom >= rightRoom - 0.4 ? -1 : 1;
    } else if (rightRoom >= 0.25) {
      side = 1;
    } else if (leftRoom >= 0.25) {
      side = -1;
    }
    if (side !== 0) {
      ai.passTarget = clamp(ahead.lateral + side * 2.9, -passLimit, passLimit);
      ai.passTimer = 1.4;
    }
  }

  // Desired lane, then a corridor check: never steer into a lane occupied by a car alongside or
  // just ahead/behind. If a car is already overlapping, ease away from it; otherwise hold lane.
  let laneGoal = ai.passTimer > 0 ? ai.passTarget : racingLineAt(course, r.s + 6) + ai.shift;
  for (const n of neighbours) {
    if (Math.abs(n.signedGap) >= 9.5) continue;
    if (Math.abs(laneGoal - n.o.lateral) >= 2.4) continue;
    if (Math.abs(r.lateral - n.o.lateral) < 2.4) {
      const side = r.lateral >= n.o.lateral ? 1 : -1;
      laneGoal = n.o.lateral + side * 2.5;
    } else {
      laneGoal = ai.lane; // hold the current lane until the corridor clears
    }
    ai.passTimer = 0;
  }
  laneGoal = clamp(laneGoal, -limit, limit);
  ai.lane += clamp(laneGoal - ai.lane, -4 * dt, 4 * dt);
  const laneAbs = ai.lane;

  // ---- pure-pursuit steering toward the lane at a speed-dependent lookahead ----
  const lookahead = 6.5 + 0.52 * speed;
  const sT = r.s + lookahead;
  const targetSample = courseSampleAt(course, sT);
  const lineShift = racingLineAt(course, sT) - racingLineAt(course, r.s + 6);
  const tLimit = Math.max(0.5, targetSample.halfWidth - car.halfWidth - 0.6);
  const targetLat = clamp(clamp(ai.lane + lineShift, -tLimit, tLimit), -tLimit, tLimit);
  const px = targetSample.x + targetSample.nx * targetLat;
  const pz = targetSample.z + targetSample.nz * targetLat;
  const dxw = px - r.x;
  const dzw = pz - r.z;
  const cosY = Math.cos(r.yaw);
  const sinY = Math.sin(r.yaw);
  const xr = dxw * cosY - dzw * sinY;
  const zf = dxw * sinY + dzw * cosY;
  const dist = Math.max(1, Math.hypot(xr, zf));
  const alpha = Math.atan2(xr, Math.max(zf, 0.5));
  const curvatureDemand = (2 * Math.sin(alpha)) / dist;
  const steerAngle = Math.atan((car.cgToFront + car.cgToRear) * curvatureDemand);

  // ---- speed target from upcoming curvature ----
  // Conservative planning margins (the car loses some grip to load transfer and trail-braking),
  // and the probe is shifted ahead so braking starts before the limit rather than at it.
  let vTarget = car.maxSpeed * ai.pace;
  const brakeDecel = 4.6; // planned braking is deliberately below the car's ~11 m/s^2 so it starts early
  const latAccelMax = car.tireGrip * G * ai.pace * 0.72;
  const horizon = Math.min(150, 18 + (speed * speed) / (2 * brakeDecel));
  for (let d = 0; d <= horizon; d += 3) {
    // use the tightest curvature in a short window ahead so single-sample wiggles don't fool the planner
    const k0 = Math.abs(courseSampleAt(course, r.s + d + 5).curvature);
    const k1 = Math.abs(courseSampleAt(course, r.s + d + 8).curvature);
    const k = Math.max(k0, k1, 0.0015);
    const vCorner = Math.sqrt(latAccelMax / k);
    const allowed = Math.sqrt(vCorner * vCorner + 2 * brakeDecel * d);
    if (allowed < vTarget) vTarget = allowed;
  }
  // car-following: do not drive through the car ahead in the same corridor
  for (const n of neighbours) {
    if (n.gap > 0.5 && n.gap < 16 && Math.abs(n.o.lateral - ai.lane) < 2.3) {
      const safe = Math.max(0, n.o.vLong + (n.gap - 5.0) * 1.4);
      if (safe < vTarget) vTarget = safe;
    }
  }
  const headingErr = wrapAngle(Math.atan2(targetSample.tx, targetSample.tz) - r.yaw);
  if (Math.abs(headingErr) > 0.3) vTarget = Math.min(vTarget, 14);

  let steer = clamp(steerAngle / steerLimit(car, speed), -1, 1);
  let throttle = 0;
  let brake = 0;
  const err = vTarget - r.vLong;
  if (err > 0.3) throttle = clamp(err / 2.5, 0.3, 1);
  else if (err < -0.35) brake = clamp(-err / 0.8, 0.35, 1);
  else throttle = 0.15;

  // ---- recovery: wrong way / stuck / finished ----
  const hereErr = wrapAngle(Math.atan2(here.tx, here.tz) - r.yaw);
  if (r.finished) {
    // roll to a stop and steer toward the side so the car is not left on the racing line
    const parkLat = clamp(here.halfWidth * 0.55, -limit, limit);
    if (Math.abs(laneAbs - parkLat) < 8) ai.lane += clamp(parkLat - ai.lane, -2 * dt, 2 * dt);
    throttle = 0;
    brake = clamp(0.35 + speed / 45, 0.35, 1);
  } else if (ai.reverseTimer > 0) {
    // back away from whatever stopped us while swinging the nose toward the track direction;
    // in reverse the steering acts inverted on yaw
    ai.reverseTimer -= dt;
    throttle = 0;
    brake = 0.9;
    steer = clamp(-hereErr * 2.5, -1, 1);
  } else if (Math.abs(hereErr) > 1.15) {
    // pointing the wrong way: turn the nose toward the track direction, reversing if pinned
    if (r.speed < 2.5) {
      ai.stuckTimer += dt;
      if (ai.stuckTimer > 0.5) {
        ai.stuckTimer = 0;
        ai.reverseTimer = 1.4;
      }
    } else {
      ai.stuckTimer = 0;
    }
    throttle = 0.28;
    brake = 0;
    steer = clamp(hereErr * 2.2, -1, 1);
  } else if (speed < 1.2 && throttle > 0.3) {
    ai.stuckTimer += dt;
    if (ai.stuckTimer > 0.8) {
      ai.stuckTimer = 0;
      ai.reverseTimer = 1.4;
    }
  } else {
    ai.stuckTimer = 0;
  }

  return { throttle, brake, steer, handbrake: false };
}

// ---------------------------------------------------------------------------
// race setup
// ---------------------------------------------------------------------------

function computeProgress(course: Course, r: RacerState): number {
  const L = course.length;
  if (r.finished) return r.lapsCompleted * L;
  const base = r.lapsCompleted * L + r.lastCheckpointS;
  const nextS = course.checkpoints[r.nextCheckpoint].s;
  const gap = mod(nextS - r.lastCheckpointS, L);
  const off = mod(r.s - r.lastCheckpointS, L);
  return base + (off <= gap + 1e-6 ? off : 0);
}

const RACER_NAMES = ["You", "Brine", "Skip", "Marlow", "Jetty", "Kelpie", "Sable", "Reef"];

export function createRace(
  course: Course = HARBOR,
  car: CarSpec = HERO_CAR,
  lapCount: number = 3,
  options: RaceOptions = {},
): RaceState {
  const laps = Math.max(1, Math.floor(lapCount));
  const aiPlayer = options.aiPlayer === true;
  const count = Math.min(options.racerCount ?? course.grid.length, course.grid.length);
  const racers: RacerState[] = [];
  for (let i = 0; i < count; i++) {
    const slot = course.grid[i];
    const sample = courseSampleAt(course, slot.s);
    const lat = clamp(slot.lateral, -(sample.halfWidth - car.halfWidth), sample.halfWidth - car.halfWidth);
    const isAI = i > 0 || aiPlayer;
    const r: RacerState = {
      index: i,
      name: i === 0 ? (aiPlayer ? "Autopilot" : RACER_NAMES[0]) : RACER_NAMES[i] ?? `AI ${i}`,
      isPlayer: i === 0,
      isAI,
      x: sample.x + sample.nx * lat,
      y: sample.y,
      z: sample.z + sample.nz * lat,
      yaw: Math.atan2(sample.tx, sample.tz),
      vLong: 0,
      vLat: 0,
      yawRate: 0,
      steer: 0,
      speed: 0,
      slip: 0,
      ax: 0,
      ay: 0,
      s: slot.s,
      prevS: slot.s,
      lateral: lat,
      trackIndex: sample.index,
      started: false,
      lap: 1,
      lapsCompleted: 0,
      nextCheckpoint: 0,
      lastCheckpointS: slot.s,
      lastCheckpointLateral: lat,
      lastCheckpointIndex: -1,
      lapStartTime: 0,
      place: i + 1,
      progress: 0,
      finished: false,
      finishTime: 0,
      throttle: 0,
      brake: 0,
      steerInput: 0,
      handbrake: false,
      speedAbsPrev: 0,
      collisionWall: 0,
      collisionCar: 0,
      slingshot: { state: "inactive", zoneIndex: -1, charge: 0, armLap: -1, attempted: false, boostTime: 0, boostAccel: 0 },
      ai: isAI ? makeAIState(course, i, slot.s) : null,
    };
    r.progress = computeProgress(course, r);
    racers.push(r);
  }
  return {
    course,
    car,
    lapCount: laps,
    time: 0,
    step: 0,
    racers,
    events: [],
    finished: false,
    complete: false,
    finishOrder: [],
    aiPlayer,
  };
}

// ---------------------------------------------------------------------------
// slingshot state machine
// ---------------------------------------------------------------------------

function crossedForward(prevS: number, s: number, L: number, gateS: number): boolean {
  const fwd = mod(s - prevS, L);
  if (fwd <= 0 || fwd >= L / 2) return false;
  const d = mod(gateS - prevS, L);
  return d > 0 && d <= fwd;
}

function crossedBackward(prevS: number, s: number, L: number, gateS: number): boolean {
  const back = mod(prevS - s, L);
  if (back <= 0 || back >= L / 2) return false;
  const d = mod(prevS - gateS, L);
  return d > 0 && d <= back;
}

function failSlingshot(r: RacerState, zone: DriftZone, state: RaceState, reason: SlingshotFailReason): void {
  const hadAttempt = r.slingshot.attempted;
  r.slingshot.state = "failed";
  r.slingshot.charge = 0;
  // a quiet zone pass with no real drift charge is not an attempt, so it is not reported as a failure
  if (hadAttempt) state.events.push({ type: "slingshotFail", racer: r.index, zone: zone.id, reason });
}

function updateSlingshot(
  state: RaceState,
  r: RacerState,
  prevS: number,
  wallImpact: number,
  dt: number,
): void {
  const course = state.course;
  const L = course.length;
  const zones = course.zones;
  const sl = r.slingshot;

  // boost timer (awarded boost keeps running regardless of zone state)
  if (sl.boostTime > 0) {
    sl.boostTime = Math.max(0, sl.boostTime - dt);
  }

  const inZone = zones.findIndex((z) => r.s >= z.startS && r.s < z.endS);

  if (sl.state === "charging") {
    const zone = zones[sl.zoneIndex];
    // wall check runs before exit so a rail hit on the exit step still kills the attempt
    if (wallImpact > WALL_MIN_IMPACT) {
      failSlingshot(r, zone, state, "wall");
    } else if (crossedForward(prevS, r.s, L, zone.endS)) {
      const atExit = courseSampleAt(course, r.s);
      const headingErr = Math.abs(wrapAngle(r.yaw - Math.atan2(atExit.tx, atExit.tz)));
      const straightened =
        r.vLong > 0 && Math.abs(r.slip) <= zone.exitMaxSlip && headingErr <= zone.exitMaxHeadingError;
      if (sl.charge <= 0) {
        // clean grip run through the zone: no attempt was ever charged, exit quietly
        sl.state = "inactive";
        sl.zoneIndex = -1;
      } else if (sl.charge >= zone.minCharge && straightened) {
        const span = Math.max(1e-6, 1 - zone.minCharge);
        const q = clamp((sl.charge - zone.minCharge) / span, 0, 1);
        const boostTime = Math.min(zone.boostMaxSeconds, zone.boostMinSeconds + (zone.boostMaxSeconds - zone.boostMinSeconds) * q);
        const earned = sl.charge;
        sl.state = "rewarded";
        sl.charge = 0;
        sl.boostTime = boostTime;
        sl.boostAccel = zone.boostAccel;
        state.events.push({
          type: "slingshotAward",
          racer: r.index,
          zone: zone.id,
          boostTime,
          charge: earned,
        });
      } else {
        failSlingshot(r, zone, state, "exit");
      }
    } else if (crossedBackward(prevS, r.s, L, zone.startS)) {
      // reversed out through the entry: abort this attempt (armLap stays, so no re-run this lap)
      failSlingshot(r, zone, state, "abort");
    } else if (r.vLong > 0.5 && Math.abs(r.slip) > zone.spinSlip) {
      failSlingshot(r, zone, state, "spin");
    } else if (
      r.vLong >= zone.minSpeed &&
      Math.abs(r.slip) >= zone.minSlip &&
      Math.abs(r.slip) <= zone.maxSlip
    ) {
      if (!sl.attempted) {
        sl.attempted = true;
        state.events.push({ type: "slingshotStart", racer: r.index, zone: zone.id });
      }
      sl.charge = Math.min(1, sl.charge + dt / zone.chargeSeconds);
    }
  } else {
    if (sl.state === "failed" && inZone === -1 && sl.boostTime <= 0) {
      sl.state = "inactive";
      sl.zoneIndex = -1;
    }
    if (sl.state === "rewarded" && sl.boostTime <= 0) {
      sl.state = "inactive";
      sl.zoneIndex = -1;
    }
    // forward entry into a zone arms a new attempt once per lap
    if (sl.state === "inactive" || sl.state === "failed") {
      for (let zi = 0; zi < zones.length; zi++) {
        const z = zones[zi];
        if (crossedForward(prevS, r.s, L, z.startS) && inZone === zi) {
          if (sl.armLap !== r.lapsCompleted) {
            // arm a fresh attempt; the slingshotStart event fires when real drift charge begins
            sl.state = "charging";
            sl.zoneIndex = zi;
            sl.charge = 0;
            sl.armLap = r.lapsCompleted;
            sl.attempted = false;
          } else {
            // re-entering the same zone in the same lap: no second attempt (blocks reverse-and-repeat grinding)
            const hadAttempt = sl.attempted;
            sl.state = "failed";
            sl.zoneIndex = zi;
            sl.charge = 0;
            if (hadAttempt) state.events.push({ type: "slingshotFail", racer: r.index, zone: z.id, reason: "blocked" });
          }
          break;
        }
      }
    }
  }
}

// ---------------------------------------------------------------------------
// collisions
// ---------------------------------------------------------------------------

interface CarContact {
  racer: number;
  other: number;
  impulse: number;
}

function worldVelocity(r: RacerState): { vx: number; vz: number } {
  const s = Math.sin(r.yaw);
  const c = Math.cos(r.yaw);
  return { vx: r.vLong * s + r.vLat * c, vz: r.vLong * c - r.vLat * s };
}

function setWorldVelocity(r: RacerState, vx: number, vz: number): void {
  const s = Math.sin(r.yaw);
  const c = Math.cos(r.yaw);
  r.vLong = vx * s + vz * c;
  r.vLat = vx * c - vz * s;
}

function collideCars(state: RaceState): CarContact[] {
  const car = state.car;
  const racers = state.racers;
  const d = car.halfLength - car.halfWidth;
  const radius = car.halfWidth;
  const contacts: CarContact[] = [];
  for (let iter = 0; iter < 2; iter++) {
    for (let i = 0; i < racers.length; i++) {
      for (let j = i + 1; j < racers.length; j++) {
        const A = racers[i];
        const B = racers[j];
        // finished cars are ghosts so they cannot block the finish line for cars still racing
        if (A.finished || B.finished) continue;
        // quick reject
        if (Math.abs(A.x - B.x) > 2 * car.halfLength + 0.5 || Math.abs(A.z - B.z) > 2 * car.halfLength + 0.5) continue;
        let bestPen = 0;
        let nx = 0;
        let nz = 0;
        for (const sa of [-1, 1]) {
          const pax = A.x + Math.sin(A.yaw) * d * sa;
          const paz = A.z + Math.cos(A.yaw) * d * sa;
          for (const sb of [-1, 1]) {
            const pbx = B.x + Math.sin(B.yaw) * d * sb;
            const pbz = B.z + Math.cos(B.yaw) * d * sb;
            const dx = pbx - pax;
            const dz = pbz - paz;
            const dist = Math.hypot(dx, dz);
            const pen = 2 * radius - dist;
            if (pen > bestPen) {
              bestPen = pen;
              if (dist > 1e-6) {
                nx = dx / dist;
                nz = dz / dist;
              } else {
                // exactly coincident: push B to A's right
                nx = Math.cos(A.yaw);
                nz = -Math.sin(A.yaw);
              }
            }
          }
        }
        if (bestPen <= 0) continue;
        // positional separation: move each car by half the deepest penetration
        const push = bestPen * 0.5 + 0.001;
        A.x -= nx * push;
        A.z -= nz * push;
        B.x += nx * push;
        B.z += nz * push;
        // impulse along the contact normal
        const va = worldVelocity(A);
        const vb = worldVelocity(B);
        const vrel = (vb.vx - va.vx) * nx + (vb.vz - va.vz) * nz;
        if (vrel < 0) {
          const restitution = 0.15;
          const jImp = (-(1 + restitution) * vrel) / 2;
          const scrub = 0.985;
          setWorldVelocity(A, (va.vx - nx * jImp) * scrub, (va.vz - nz * jImp) * scrub);
          setWorldVelocity(B, (vb.vx + nx * jImp) * scrub, (vb.vz + nz * jImp) * scrub);
          A.yawRate *= 0.92;
          B.yawRate *= 0.92;
          // per-racer impulse magnitude in m/s (equal masses); report each contact once
          if (iter === 0) {
            contacts.push({ racer: A.index, other: B.index, impulse: jImp });
            contacts.push({ racer: B.index, other: A.index, impulse: jImp });
          }
        }
      }
    }
  }
  return contacts;
}

// ---------------------------------------------------------------------------
// stepping
// ---------------------------------------------------------------------------

function sanitizeInput(input: RaceInput | undefined): RaceInput {
  const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  return {
    throttle: clamp(num(input?.throttle), 0, 1),
    brake: clamp(num(input?.brake), 0, 1),
    steer: clamp(num(input?.steer), -1, 1),
    handbrake: input?.handbrake === true,
  };
}

/**
 * Advance the whole race by one fixed step (FIXED_DT seconds). `input` drives racer 0 (the player)
 * unless the race runs with `aiPlayer`. Step exactly 120 times per simulated second.
 * Returns the events emitted during this step (also available as `state.events`).
 */
export function stepRace(state: RaceState, input: RaceInput): RaceEvent[] {
  const course = state.course;
  const car = state.car;
  const L = course.length;
  const dt = FIXED_DT;
  state.step += 1;
  state.time = state.step * dt;
  state.events = [];

  const playerInput = sanitizeInput(input);

  for (const r of state.racers) {
    r.collisionWall = Math.max(0, r.collisionWall - dt * 2.5);
    r.collisionCar = Math.max(0, r.collisionCar - dt * 2.5);
    r.prevS = r.s;
    r.speedAbsPrev = Math.hypot(r.vLong, r.vLat);

    let applied: RaceInput;
    if (r === state.racers[0] && !state.aiPlayer) {
      applied = r.finished ? { throttle: 0, brake: 0.6, steer: 0, handbrake: false } : playerInput;
    } else {
      applied = driveAI(state, r, dt);
      if (r.finished) applied = { ...applied, throttle: 0 };
    }
    r.throttle = applied.throttle;
    r.brake = applied.brake;
    r.steerInput = applied.steer;
    r.handbrake = applied.handbrake;
    const boostAccel = r.slingshot.boostTime > 0 ? r.slingshot.boostAccel : 0;
    stepVehicle(r, car, applied, boostAccel, dt);
  }

  // car-car contacts (before rail clamping so the rails get the last word)
  const contacts = collideCars(state);
  const carImpulse = new Array<number>(state.racers.length).fill(0);
  for (const c of contacts) {
    if (c.impulse > carImpulse[c.racer]) carImpulse[c.racer] = c.impulse;
    if (c.impulse > CAR_EVENT_IMPACT) {
      state.events.push({ type: "car", racer: c.racer, other: c.other, impulse: c.impulse });
      const r = state.racers[c.racer];
      r.collisionCar = Math.max(r.collisionCar, clamp(c.impulse / 6, 0.15, 1));
    }
  }

  for (const r of state.racers) {
    const prevS = r.prevS;
    // ---- project onto the track, then clamp against the rails ----
    const proj = projectOnCourse(course, r.x, r.z, r.trackIndex);
    const railLimit = proj.halfWidth - car.halfWidth;
    let lat = proj.lateral;
    let wallImpact = 0;
    if (Math.abs(lat) > railLimit) {
      const sign = Math.sign(lat);
      const footX = r.x - proj.nx * lat;
      const footZ = r.z - proj.nz * lat;
      const { vx, vz } = worldVelocity(r);
      const vn = (vx * proj.nx + vz * proj.nz) * sign; // outward speed into the rail
      if (vn > 0) {
        wallImpact = vn;
        const vt = vx * proj.tx + vz * proj.tz;
        const loss = Math.min(0.5, 0.06 + 0.04 * vn);
        const vtNew = vt * (1 - loss);
        const vnNew = -0.18 * vn * sign;
        setWorldVelocity(r, proj.tx * vtNew + proj.nx * vnNew, proj.tz * vtNew + proj.nz * vnNew);
        r.yawRate *= 0.55;
      }
      r.x = footX + proj.nx * sign * railLimit;
      r.z = footZ + proj.nz * sign * railLimit;
      lat = sign * railLimit;
      if (wallImpact > WALL_MIN_IMPACT) {
        r.collisionWall = Math.max(r.collisionWall, clamp(wallImpact / 6, 0.15, 1));
        state.events.push({ type: "wall", racer: r.index, impulse: wallImpact });
      }
    }
    r.s = proj.s;
    r.lateral = lat;
    r.y = proj.y;
    r.trackIndex = proj.index;
    r.speed = Math.hypot(r.vLong, r.vLat);
    r.slip = r.speed > 0.4 ? Math.atan2(r.vLat, r.vLong) : 0;

    // ---- ordered checkpoints, laps and finish ----
    if (!r.finished) {
      const cp = course.checkpoints[r.nextCheckpoint];
      if (crossedForward(prevS, r.s, L, cp.s)) {
        const passed = cp.index;
        r.lastCheckpointS = cp.s;
        r.lastCheckpointLateral = r.lateral;
        r.lastCheckpointIndex = passed;
        r.nextCheckpoint = (passed + 1) % course.checkpoints.length;
        if (passed === 0 && !r.started) {
          // rolling off the grid across the line starts lap 1 (the grid sits behind the line)
          r.started = true;
          r.lapStartTime = state.time;
          state.events.push({ type: "checkpoint", racer: r.index, checkpoint: 0, lap: 1 });
        } else if (passed === 0) {
          r.lapsCompleted += 1;
          const lapTime = state.time - r.lapStartTime;
          r.lapStartTime = state.time;
          if (r.lapsCompleted >= state.lapCount) {
            r.finished = true;
            r.finishTime = state.time;
            state.finishOrder.push(r.index);
            state.events.push({ type: "finish", racer: r.index, place: state.finishOrder.length, time: state.time });
          } else {
            r.lap = r.lapsCompleted + 1;
            state.events.push({
              type: "lap",
              racer: r.index,
              lap: r.lapsCompleted,
              lapTime,
              totalTime: state.time,
            });
          }
        } else {
          state.events.push({ type: "checkpoint", racer: r.index, checkpoint: passed, lap: r.lap });
        }
      }
    }

    // ---- slingshot zones ----
    updateSlingshot(state, r, prevS, wallImpact, dt);

    r.progress = computeProgress(course, r);
  }

  // ---- places: finished racers by finish time, then everyone else by validated progress ----
  const order = state.racers.slice().sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime || a.index - b.index;
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    return b.progress - a.progress || a.index - b.index;
  });
  for (let i = 0; i < order.length; i++) order[i].place = i + 1;

  state.finished = state.racers[0].finished;
  state.complete = state.racers.every((r) => r.finished);
  return state.events;
}

/**
 * Put the player's car back at the last valid checkpoint (its grid slot before the first checkpoint
 * is passed) at rest, facing along the track. Does not advance checkpoints, laps or progress.
 */
export function resetPlayer(state: RaceState): void {
  const r = state.racers[0];
  if (!r || r.finished) return;
  const course = state.course;
  const car = state.car;
  const sample = courseSampleAt(course, r.lastCheckpointS);
  const lat = clamp(r.lastCheckpointLateral, -(sample.halfWidth - car.halfWidth), sample.halfWidth - car.halfWidth);
  r.s = mod(r.lastCheckpointS, course.length);
  r.prevS = r.s;
  r.x = sample.x + sample.nx * lat;
  r.z = sample.z + sample.nz * lat;
  r.y = sample.y;
  r.yaw = Math.atan2(sample.tx, sample.tz);
  r.vLong = 0;
  r.vLat = 0;
  r.yawRate = 0;
  r.steer = 0;
  r.ax = 0;
  r.ay = 0;
  r.speed = 0;
  r.slip = 0;
  r.speedAbsPrev = 0;
  r.lateral = lat;
  r.trackIndex = sample.index;
  r.collisionWall = 0;
  r.collisionCar = 0;
  r.throttle = 0;
  r.brake = 0;
  r.steerInput = 0;
  r.handbrake = false;
  const sl = r.slingshot;
  sl.boostTime = 0;
  sl.boostAccel = 0;
  sl.charge = 0;
  const inZone = course.zones.findIndex((z) => r.s >= z.startS && r.s < z.endS);
  if (inZone >= 0) {
    // a reset inside a zone must not allow re-arming in the same lap
    sl.state = "failed";
    sl.zoneIndex = inZone;
    sl.armLap = r.lapsCompleted;
  } else {
    sl.state = "inactive";
    sl.zoneIndex = -1;
  }
  sl.attempted = sl.state === "failed";
  r.progress = computeProgress(course, r);
  state.events.push({ type: "reset", racer: r.index, checkpoint: r.lastCheckpointIndex });
}
