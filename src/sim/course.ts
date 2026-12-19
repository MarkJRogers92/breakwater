// Track geometry: closed centripetal Catmull-Rom centreline, resampled at uniform
// arc length. Pure data + pure helpers, no rendering concepts.

export type Vec2 = readonly [number, number];

/** Per-sample description of the track at arc length `s` (metres from the start/finish line). */
export interface TrackSample {
  /** Index in `Course.samples` (sample i sits at s = i * ds). */
  index: number;
  /** Arc length from the start/finish line, metres. */
  s: number;
  /** Centreline world position: x/z on the ground plane, y = surface elevation. */
  x: number;
  y: number;
  z: number;
  /** Unit tangent (direction of travel). Yaw 0 means tangent = (0, +1) i.e. +z. */
  tx: number;
  tz: number;
  /** Unit lateral (right of travel). At yaw 0 this is +x. */
  nx: number;
  nz: number;
  width: number;
  halfWidth: number;
  /** Signed curvature, 1/m. Positive = turning right (yaw increasing, toward +x at yaw 0). */
  curvature: number;
  /** World-space rail (boundary) positions at lateral = -halfWidth / +halfWidth. */
  leftX: number;
  leftZ: number;
  rightX: number;
  rightZ: number;
}

export interface TrackProjection {
  index: number;
  s: number;
  /** Signed lateral offset from the centreline, metres. + = right of travel direction. */
  lateral: number;
  y: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
  halfWidth: number;
  curvature: number;
}

export interface CourseCheckpoint {
  index: number;
  s: number;
  x: number;
  y: number;
  z: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
  halfWidth: number;
}

export interface GridSlot {
  s: number;
  lateral: number;
  yaw: number;
}

export type RegionKind = "straight" | "bend" | "hairpin" | "sweeper" | "corner";

export interface TrackRegion {
  id: string;
  label: string;
  kind: RegionKind;
  /** Arc-length range. Wraps across the start line when endS < startS. */
  startS: number;
  endS: number;
}

/**
 * A marked drift zone where the Slingshot can be charged. All thresholds are in SI units
 * (m/s, radians, seconds, m/s^2) and belong to the zone so future tracks can tune their own.
 */
export interface DriftZone {
  id: string;
  name: string;
  startS: number;
  endS: number;
  /** Extra track width (m) blended in around the zone; 0 = no widening. */
  widen: number;
  minSpeed: number;
  /** Qualifying controlled slip band (|body slip angle|, radians). */
  minSlip: number;
  maxSlip: number;
  /** |body slip angle| above this while charging = spin, attempt killed. */
  spinSlip: number;
  /** Seconds of qualifying slip needed for a full charge (0..1). */
  chargeSeconds: number;
  /** Minimum charge (0..1) required for an award at zone exit. */
  minCharge: number;
  /** At the forward exit the car must be straightened: |body slip| <= exitMaxSlip, forward, and heading within exitMaxHeadingError of the track tangent. */
  exitMaxSlip: number;
  exitMaxHeadingError: number;
  /** Boost duration awarded scales from boostMinSeconds (at minCharge) to boostMaxSeconds (at full charge). */
  boostMinSeconds: number;
  boostMaxSeconds: number;
  /** Extra forward acceleration while boosting, m/s^2. */
  boostAccel: number;
}

export interface Course {
  id: string;
  name: string;
  /** Total centreline length in metres. */
  length: number;
  sampleCount: number;
  /** Uniform arc-length samples: sample i is at s = i * length / sampleCount. */
  samples: TrackSample[];
  checkpoints: CourseCheckpoint[];
  grid: GridSlot[];
  regions: TrackRegion[];
  zones: DriftZone[];
  /** World-space axis aligned bounding box of the centreline. */
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number; maxY: number };
  /** AI racing line as lateral offset per sample (metres). */
  racingLine: number[];
}

export interface ZoneDefinition {
  id: string;
  name?: string;
  startS: number;
  endS: number;
  widen?: number;
  minSpeed?: number;
  minSlip?: number;
  maxSlip?: number;
  spinSlip?: number;
  chargeSeconds?: number;
  minCharge?: number;
  exitMaxSlip?: number;
  exitMaxHeadingError?: number;
  boostMinSeconds?: number;
  boostMaxSeconds?: number;
  boostAccel?: number;
}

export interface CourseDefinition {
  id: string;
  name: string;
  /** Closed loop of centreline control points (x, z) in metres. */
  points: Vec2[];
  /** World point (x, z) that arc length 0 (the start/finish line) is projected onto. Default [0, 0]. */
  start?: Vec2;
  baseWidth?: number;
  sampleCount?: number;
  /** One smooth cosine hill: flat before startS and after endS. */
  elevation?: { startS: number; endS: number; height: number };
  zones?: ZoneDefinition[];
  regions?: { id: string; label?: string; kind: RegionKind; startS: number; endS: number }[];
  checkpointCount?: number;
  /** Grid slots expressed as distance behind the start line and lateral offset. */
  grid?: { behind: number; lateral: number }[];
}

const ZONE_DEFAULTS = {
  widen: 0,
  minSpeed: 9,
  minSlip: 0.14,
  maxSlip: 0.55,
  spinSlip: 0.95,
  chargeSeconds: 1.5,
  minCharge: 0.35,
  exitMaxSlip: 0.2,
  exitMaxHeadingError: 0.3,
  boostMinSeconds: 0.5,
  boostMaxSeconds: 1.5,
  boostAccel: 6,
} as const;

export const mod = (a: number, n: number): number => ((a % n) + n) % n;

const smoothstep = (t: number): number => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: readonly number[], u: number): number {
  const a1 = ((t[1] - u) * p0 + (u - t[0]) * p1) / (t[1] - t[0]);
  const a2 = ((t[2] - u) * p1 + (u - t[1]) * p2) / (t[2] - t[1]);
  const a3 = ((t[3] - u) * p2 + (u - t[2]) * p3) / (t[3] - t[2]);
  const b1 = ((t[2] - u) * a1 + (u - t[0]) * a2) / (t[2] - t[0]);
  const b2 = ((t[3] - u) * a2 + (u - t[1]) * a3) / (t[3] - t[1]);
  return ((t[2] - u) * b1 + (u - t[1]) * b2) / (t[2] - t[1]);
}

/**
 * Sample a closed centripetal Catmull-Rom spline densely and resample it at uniform arc length.
 * Sample 0 is placed at the centreline point closest to `start` (perpendicular projection).
 */
function sampleClosedSpline(points: Vec2[], count: number, start: Vec2): { x: number; z: number }[] {
  const n = points.length;
  const dense: { x: number; z: number }[] = [];
  const SUB = 48;
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    const knot = (a: Vec2, b: Vec2) => Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1]));
    const t0 = 0;
    const t1 = t0 + knot(p0, p1);
    const t2 = t1 + knot(p1, p2);
    const t3 = t2 + knot(p2, p3);
    const t = [t0, t1, t2, t3] as const;
    for (let k = 0; k < SUB; k++) {
      const u = t1 + ((t2 - t1) * k) / SUB;
      dense.push({
        x: catmullRom(p0[0], p1[0], p2[0], p3[0], t, u),
        z: catmullRom(p0[1], p1[1], p2[1], p3[1], t, u),
      });
    }
  }
  const m = dense.length;
  const cum = new Float64Array(m + 1);
  for (let i = 1; i <= m; i++) {
    const a = dense[i - 1];
    const b = dense[i % m];
    cum[i] = cum[i - 1] + Math.hypot(b.x - a.x, b.z - a.z);
  }
  const total = cum[m];
  // arc length of the point on the centreline nearest to `start`
  let phase = 0;
  let phaseD = Infinity;
  for (let i = 0; i < m; i++) {
    const a = dense[i];
    const b = dense[(i + 1) % m];
    const ex = b.x - a.x;
    const ez = b.z - a.z;
    const len2 = ex * ex + ez * ez || 1;
    const t = Math.max(0, Math.min(1, ((start[0] - a.x) * ex + (start[1] - a.z) * ez) / len2));
    const qx = a.x + ex * t;
    const qz = a.z + ez * t;
    const d = (start[0] - qx) * (start[0] - qx) + (start[1] - qz) * (start[1] - qz);
    if (d < phaseD) {
      phaseD = d;
      phase = cum[i] + t * (cum[i + 1] - cum[i]);
    }
  }
  const out: { x: number; z: number }[] = [];
  let j = 0;
  for (let i = 0; i < count; i++) {
    const target = mod(phase + (total * i) / count, total);
    while (j < m - 1 && cum[j + 1] < target) j++;
    while (j > 0 && cum[j] > target) j--;
    const a = dense[j];
    const b = dense[(j + 1) % m];
    const f = (target - cum[j]) / (cum[j + 1] - cum[j] || 1);
    out.push({ x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f });
  }
  return out;
}

/** Smooth a closed polyline in place (keeps shape, removes spline curvature kinks at joints). */
function smoothClosed(pts: { x: number; z: number }[], passes: number, weight = 0.25): void {
  const n = pts.length;
  for (let p = 0; p < passes; p++) {
    const tmpX = pts.map((q) => q.x);
    const tmpZ = pts.map((q) => q.z);
    for (let i = 0; i < n; i++) {
      const a = (i - 1 + n) % n;
      const b = (i + 1) % n;
      pts[i].x = (1 - 2 * weight) * tmpX[i] + weight * (tmpX[a] + tmpX[b]);
      pts[i].z = (1 - 2 * weight) * tmpZ[i] + weight * (tmpZ[a] + tmpZ[b]);
    }
  }
}

function windowWeight(s: number, startS: number, endS: number, ramp: number, L: number): number {
  const span = mod(endS - startS, L);
  const d = mod(s - startS, L);
  if (d <= span) return 1;
  if (d <= span + ramp) return 1 - smoothstep((d - span) / ramp);
  if (d >= L - ramp) return smoothstep((L - d) / ramp);
  return 0;
}

export function buildCourse(def: CourseDefinition): Course {
  const count = def.sampleCount ?? 720;
  const baseWidth = def.baseWidth ?? 11;
  const pts = sampleClosedSpline(def.points, count, def.start ?? [0, 0]);
  smoothClosed(pts, 4);

  // dense arc length after smoothing
  let length = 0;
  for (let i = 0; i < count; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % count];
    length += Math.hypot(b.x - a.x, b.z - a.z);
  }
  const ds = length / count;

  const zones: DriftZone[] = (def.zones ?? []).map((z) => ({
    ...ZONE_DEFAULTS,
    ...z,
    name: z.name ?? z.id,
  }));

  const elevation = def.elevation;
  const elevationAt = (s: number): number => {
    if (!elevation) return 0;
    const span = elevation.endS - elevation.startS;
    if (s <= elevation.startS || s >= elevation.endS) return 0;
    return (elevation.height / 2) * (1 - Math.cos((2 * Math.PI * (s - elevation.startS)) / span));
  };

  const widthAt = (s: number): number => {
    let w = baseWidth;
    for (const z of zones) {
      if (z.widen !== 0) w += z.widen * windowWeight(s, z.startS, z.endS, 15, length);
    }
    return w;
  };

  // raw samples with finite-difference tangents
  const raw = pts.map((p, i) => {
    const prev = pts[(i - 1 + count) % count];
    const next = pts[(i + 1) % count];
    let tx = next.x - prev.x;
    let tz = next.z - prev.z;
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl;
    tz /= tl;
    return {
      x: p.x,
      z: p.z,
      tx,
      tz,
      nx: tz, // right of travel: for tangent (tx, tz) the right vector is (tz, -tx)
      nz: -tx,
      yaw: Math.atan2(tx, tz),
    };
  });

  const samples: TrackSample[] = raw.map((r, i) => {
    const s = i * ds;
    const prev = raw[(i - 1 + count) % count];
    const next = raw[(i + 1) % count];
    let dy = next.yaw - prev.yaw;
    while (dy > Math.PI) dy -= 2 * Math.PI;
    while (dy < -Math.PI) dy += 2 * Math.PI;
    const curvature = dy / (2 * ds);
    const y = elevationAt(s);
    const halfWidth = widthAt(s) / 2;
    return {
      index: i,
      s,
      x: r.x,
      y,
      z: r.z,
      tx: r.tx,
      tz: r.tz,
      nx: r.nx,
      nz: r.nz,
      width: halfWidth * 2,
      halfWidth,
      curvature,
      leftX: r.x - r.nx * halfWidth,
      leftZ: r.z - r.nz * halfWidth,
      rightX: r.x + r.nx * halfWidth,
      rightZ: r.z + r.nz * halfWidth,
    };
  });

  // AI racing line: drift toward the inside of each bend, clamped inside the rails, then smoothed.
  const racingLine = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    const s = samples[i];
    const limit = Math.max(0, s.halfWidth - 1.9);
    racingLine[i] = Math.max(-limit, Math.min(limit, s.curvature * 110));
  }
  const smoothLine = (radius: number) => {
    let acc = 0;
    for (let k = -radius; k <= radius; k++) acc += racingLine[mod(k, count)];
    const out = new Float64Array(count);
    for (let i = 0; i < count; i++) {
      out[i] = acc / (2 * radius + 1);
      acc += racingLine[mod(i + radius + 1, count)] - racingLine[mod(i - radius, count)];
    }
    racingLine.set(out);
  };
  smoothLine(10);
  smoothLine(10);

  const checkpointCount = def.checkpointCount ?? 8;
  const checkpoints: CourseCheckpoint[] = [];
  for (let k = 0; k < checkpointCount; k++) {
    const s = (k * length) / checkpointCount;
    const sample = courseSampleAt({ length, sampleCount: count, samples }, s);
    checkpoints.push({
      index: k,
      s,
      x: sample.x,
      y: sample.y,
      z: sample.z,
      tx: sample.tx,
      tz: sample.tz,
      nx: sample.nx,
      nz: sample.nz,
      halfWidth: sample.halfWidth,
    });
  }

  const gridDef = def.grid ?? [
    { behind: 8, lateral: -2.2 },
    { behind: 13, lateral: 2.2 },
    { behind: 18, lateral: -2.2 },
    { behind: 23, lateral: 2.2 },
    { behind: 28, lateral: -2.2 },
  ];
  const grid: GridSlot[] = gridDef.map((g) => {
    const sample = courseSampleAt({ length, sampleCount: count, samples }, -g.behind);
    return { s: mod(-g.behind, length), lateral: g.lateral, yaw: Math.atan2(sample.tx, sample.tz) };
  });

  const regions: TrackRegion[] = (def.regions ?? []).map((r) => ({
    id: r.id,
    label: r.label ?? r.id,
    kind: r.kind,
    startS: r.startS,
    endS: r.endS,
  }));

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let maxY = -Infinity;
  for (const s of samples) {
    minX = Math.min(minX, s.x);
    maxX = Math.max(maxX, s.x);
    minZ = Math.min(minZ, s.z);
    maxZ = Math.max(maxZ, s.z);
    maxY = Math.max(maxY, s.y);
  }

  return {
    id: def.id,
    name: def.name,
    length,
    sampleCount: count,
    samples,
    checkpoints,
    grid,
    regions,
    zones,
    bounds: { minX, maxX, minZ, maxZ, maxY },
    racingLine: Array.from(racingLine),
  };
}

/** Interpolated track sample at arc length s (wraps around the loop). Allocates a fresh object. */
export function courseSampleAt(course: Pick<Course, "length" | "sampleCount" | "samples">, s: number): TrackSample {
  const L = course.length;
  const N = course.sampleCount;
  const ds = L / N;
  const ss = mod(s, L);
  const i = Math.floor(ss / ds) % N;
  const t = ss / ds - Math.floor(ss / ds);
  const a = course.samples[i];
  const b = course.samples[(i + 1) % N];
  const tx = a.tx + (b.tx - a.tx) * t;
  const tz = a.tz + (b.tz - a.tz) * t;
  const tl = Math.hypot(tx, tz) || 1;
  const ntx = tx / tl;
  const ntz = tz / tl;
  const halfWidth = a.halfWidth + (b.halfWidth - a.halfWidth) * t;
  const y = a.y + (b.y - a.y) * t;
  const x = a.x + (b.x - a.x) * t;
  const z = a.z + (b.z - a.z) * t;
  return {
    index: i,
    s: ss,
    x,
    y,
    z,
    tx: ntx,
    tz: ntz,
    nx: ntz,
    nz: -ntx,
    width: halfWidth * 2,
    halfWidth,
    curvature: a.curvature + (b.curvature - a.curvature) * t,
    leftX: x - ntz * halfWidth,
    leftZ: z + ntx * halfWidth,
    rightX: x + ntz * halfWidth,
    rightZ: z - ntx * halfWidth,
  };
}

/** Arc length of the sample with the given index (wraps). */
export function sampleS(course: Pick<Course, "length" | "sampleCount">, index: number): number {
  return mod(index, course.sampleCount) * (course.length / course.sampleCount);
}

/** Signed forward arc-length delta from a to b in (-L/2, L/2]. */
export function arcDelta(course: Pick<Course, "length">, a: number, b: number): number {
  const L = course.length;
  let d = mod(b - a, L);
  if (d > L / 2) d -= L;
  return d;
}

/**
 * Project a world point (x, z) onto the centreline. Returns arc length s, signed lateral offset
 * (+ = right of travel), surface y, tangent, lateral basis and local width.
 * `hintIndex` is the previous nearest sample; a local search is expanded to a full scan if needed.
 */
export function projectOnCourse(
  course: Pick<Course, "length" | "sampleCount" | "samples">,
  x: number,
  z: number,
  hintIndex?: number,
): TrackProjection {
  const L = course.length;
  const N = course.sampleCount;
  const ds = L / N;
  const samples = course.samples;
  const dist2 = (i: number): number => {
    const s = samples[i];
    const dx = x - s.x;
    const dz = z - s.z;
    return dx * dx + dz * dz;
  };
  let best = 0;
  if (hintIndex !== undefined) {
    const hint = mod(Math.round(hintIndex), N);
    best = hint;
    let bestD = dist2(hint);
    const win = 14;
    for (let k = -win; k <= win; k++) {
      const i = mod(hint + k, N);
      const d = dist2(i);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    // left the window (reset/teleport): fall back to a full scan
    if (mod(best - hint + N, N) === win || mod(best - hint + N, N) === N - win) {
      let gBest = best;
      let gD = bestD;
      for (let i = 0; i < N; i++) {
        const d = dist2(i);
        if (d < gD) {
          gD = d;
          gBest = i;
        }
      }
      best = gBest;
    }
  } else {
    let bestD = Infinity;
    for (let i = 0; i < N; i++) {
      const d = dist2(i);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
  }

  // refine on the two adjacent segments
  let segStart = best;
  let segT = 0;
  let bestD = Infinity;
  for (const offset of [-1, 0]) {
    const ia = mod(best + offset, N);
    const ib = (ia + 1) % N;
    const a = samples[ia];
    const b = samples[ib];
    const ex = b.x - a.x;
    const ez = b.z - a.z;
    const len2 = ex * ex + ez * ez || 1;
    let t = ((x - a.x) * ex + (z - a.z) * ez) / len2;
    t = Math.max(0, Math.min(1, t));
    const qx = a.x + ex * t;
    const qz = a.z + ez * t;
    const d = (x - qx) * (x - qx) + (z - qz) * (z - qz);
    if (d < bestD) {
      bestD = d;
      segStart = ia;
      segT = t;
    }
  }
  const a = samples[segStart];
  const b = samples[(segStart + 1) % N];
  let tx = a.tx + (b.tx - a.tx) * segT;
  let tz = a.tz + (b.tz - a.tz) * segT;
  const tl = Math.hypot(tx, tz) || 1;
  tx /= tl;
  tz /= tl;
  const nx = tz;
  const nz = -tx;
  const qx = a.x + (b.x - a.x) * segT;
  const qz = a.z + (b.z - a.z) * segT;
  const s = mod((segStart + segT) * ds, L);
  return {
    index: best,
    s,
    lateral: (x - qx) * nx + (z - qz) * nz,
    y: a.y + (b.y - a.y) * segT,
    tx,
    tz,
    nx,
    nz,
    halfWidth: a.halfWidth + (b.halfWidth - a.halfWidth) * segT,
    curvature: a.curvature + (b.curvature - a.curvature) * segT,
  };
}

// ---------------------------------------------------------------------------
// HARBOR: the first playable circuit. Coordinates are (x, z) metres, y-up world.
// Layout: dock straight along +z (start/finish at origin) -> broad right-hand drift bend
// (R~58m, widened) -> link straight -> tight right-hand hairpin (R~26m) -> fast left
// sweeper (R~70-100m) with a mild hill -> back straight -> right-hand final corner -> dock.
// ---------------------------------------------------------------------------

const HARBOR_POINTS: Vec2[] = [
  // dock straight along +z, start/finish at (0, 0)
  [0, -55], [0, -25], [0, 0], [0, 30], [0, 60], [0, 90], [0, 120],
  // first bend: broad right-hand bend (+z -> +x), R=55
  [4.2, 141.0], [16.1, 158.9], [33.9, 170.8], [55, 175],
  // link straight along +x
  [80, 175], [105, 175], [130, 175], [155, 175],
  // hairpin: right-hand R=30, +x -> -x
  [170, 171], [181, 160], [185, 145], [181, 130], [170, 119], [155, 115],
  // short link heading -x
  [135, 115],
  // fast left sweeper R=75, -x -> -z
  [106.3, 109.3], [82.0, 93.0], [65.7, 68.7], [60, 40],
  // straight heading -z
  [60, 15], [60, -10], [60, -35], [60, -55],
  // final right-hand corner R=30, -z -> +z
  [56.0, -70], [45, -81], [30, -85], [15, -81], [4, -70],
];

// Arc lengths below were measured from the sampled centreline of HARBOR_POINTS.
export const HARBOR: Course = buildCourse({
  id: "harbor",
  name: "Breakwater Harbor",
  points: HARBOR_POINTS,
  baseWidth: 11,
  sampleCount: 720,
  elevation: { startS: 400, endS: 580, height: 3.5 },
  zones: [
    {
      id: "drift-bend",
      name: "Drift Bend",
      startS: 118,
      endS: 220,
      widen: 5,
    },
  ],
  regions: [
    { id: "dock-straight", label: "Dock Straight", kind: "straight", startS: 740, endS: 110 },
    { id: "drift-bend", label: "Drift Bend", kind: "bend", startS: 110, endS: 228 },
    { id: "link-straight", label: "Quay Link", kind: "straight", startS: 228, endS: 296 },
    { id: "hairpin", label: "Lighthouse Hairpin", kind: "hairpin", startS: 296, endS: 402 },
    { id: "quay-link", label: "Quay Link", kind: "straight", startS: 402, endS: 415 },
    { id: "sweeper", label: "Breakwater Sweeper", kind: "sweeper", startS: 415, endS: 565 },
    { id: "back-straight", label: "South Straight", kind: "straight", startS: 565, endS: 622 },
    { id: "final-corner", label: "Pier Corner", kind: "corner", startS: 622, endS: 740 },
  ],
  checkpointCount: 8,
  grid: [
    { behind: 8, lateral: -2.2 },
    { behind: 13, lateral: 2.2 },
    { behind: 18, lateral: -2.2 },
    { behind: 23, lateral: 2.2 },
    { behind: 28, lateral: -2.2 },
  ],
});
