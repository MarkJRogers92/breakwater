// Procedural race cars: extruded lower hull, separate tinted glass, pillars, aero, lights, wheels,
// reflective clearcoat paint, contact shadow and a soft headlight pool. Local coordinates: +z forward.
import * as THREE from "three/webgpu";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import {
  abs,
  clamp,
  fwidth,
  materialClearcoat,
  materialClearcoatRoughness,
  materialColor,
  materialMetalness,
  materialRoughness,
  max,
  mix,
  mx_noise_float,
  positionLocal,
  smoothstep,
  uniform,
  vec3,
} from "three/tsl";
import { courseSampleAt, type Course, type TrackSample } from "../sim/course.ts";
import type { RaceSnapshot } from "../sim/race.ts";
import { makeGlassReflectionTexture, makeLightPoolTexture, makeNumberTexture, makeShadowBlobTexture, makeTyreTexture } from "./textures.ts";

interface TeamSpec {
  color: number;
  accent: number;
  number: string;
  metalness: number;
  numberBg: string;
  numberFg: string;
}

const TEAMS: TeamSpec[] = [
  { color: 0x2a72bd, accent: 0xf3f5f8, number: "07", metalness: 0.68, numberBg: "#f4eee2", numberFg: "#15171a" },
  { color: 0x1c7f8f, accent: 0xffd27a, number: "12", metalness: 0.68, numberBg: "#f4eee2", numberFg: "#10181d" },
  { color: 0xe2d6bf, accent: 0x1f3345, number: "24", metalness: 0.3, numberBg: "#18242e", numberFg: "#f1eadb" },
  { color: 0x35446b, accent: 0xffb14b, number: "31", metalness: 0.66, numberBg: "#ffb14b", numberFg: "#11161f" },
  { color: 0x3d5a44, accent: 0xf3e5c4, number: "44", metalness: 0.55, numberBg: "#f4eee2", numberFg: "#122017" },
];

const WHEEL_RADIUS = 0.35;
const FRONT_Z = 1.27;
const REAR_Z = -1.35;
export const HERO_WHEEL_FIT = {
  radius: WHEEL_RADIUS, width: 0.27, frontZ: FRONT_Z, rearZ: REAR_Z,
  frontX: 0.68, rearX: 0.72, backX: 0.325, cutRadius: 0.412, lipRadius: 0.405,
} as const;
const SHADOW_WIDTH = 3.0;
const SHADOW_LENGTH = 5.2;

export interface CarVisual {
  root: THREE.Group;
  shadow: THREE.Mesh<THREE.PlaneGeometry>;
  steerPivots: THREE.Object3D[];
  spins: THREE.Object3D[];
  tailMat: THREE.MeshStandardNodeMaterial;
  wheelAngle: number;
  steerAngle: number;
}

function strut(a: THREE.Vector3, b: THREE.Vector3, radius: number, mat: THREE.Material): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, 7), mat);
  mesh.position.copy(a).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  mesh.castShadow = true;
  return mesh;
}

/** Slim flat body pillar (replaces round tube struts that read as roll-cage bars). */
function panelBetween(a: THREE.Vector3, b: THREE.Vector3, width: number, thick: number, mat: THREE.Material): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const mesh = new THREE.Mesh(new RoundedBoxGeometry(width, len, thick, 2, Math.min(width, thick) * 0.32), mat);
  mesh.position.copy(a).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  mesh.castShadow = true;
  return mesh;
}

export function hullGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const pts: [number, number][] = [
    [-1.96, 0.38], [-2.065, 0.52], [-2.12, 0.62], [-2.105, 0.77], [-2.045, 0.85],
    [-1.76, 0.933], [-1.04, 0.985],
    [0.55, 0.97], [1.25, 0.89], [1.9, 0.8], [2.13, 0.65], [2.15, 0.42], [1.86, 0.31], [-1.65, 0.31],
  ];
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
  shape.closePath();
  const depth = 1.56;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelSize: 0.085,
    bevelThickness: 0.07,
    bevelSegments: 5,
    steps: 1,
    curveSegments: 4,
  });
  geo.rotateY(-Math.PI / 2);
  geo.translate(depth / 2, 0, 0);
  const pos = geo.getAttribute("position");
  for (let i = 0; i < pos.count; i++) {
    const taper = THREE.MathUtils.smoothstep(Math.abs(pos.getZ(i)), 1.42, 2.17);
    pos.setX(i, pos.getX(i) * (1 - 0.105 * taper));
  }
  geo.computeVertexNormals();
  return geo;
}

function keyLerp(keys: readonly (readonly [number, number])[], z: number): number {
  if (z <= keys[0][0]) return keys[0][1];
  const last = keys[keys.length - 1];
  if (z >= last[0]) return last[1];
  for (let i = 0; i < keys.length - 1; i++) {
    const [z0, v0] = keys[i];
    const [z1, v1] = keys[i + 1];
    if (z <= z1) return v0 + ((v1 - v0) * (z - z0)) / (z1 - z0);
  }
  return last[1];
}

/**
 * Hero-only lofted hull: real rounded/crowned cross-sections swept down the body instead of the
 * rivals' flat extruded slab. Keeps the same footprint, wheel stations and rear lamp/fascia envelope.
 */
const HERO_TOP_KEYS: readonly (readonly [number, number])[] = [
  [-2.145, 0.865], [-2.06, 0.885], [-1.9, 0.93], [-1.7, 0.965], [-1.4, 0.995], [-1.1, 1.01],
  [-0.7, 1.017], [-0.2, 1.012], [0.2, 0.995], [0.6, 0.975], [1.05, 0.935], [1.5, 0.878],
  [1.85, 0.82], [2.05, 0.77], [2.13, 0.735], [2.16, 0.70],
];
const HERO_BOTTOM_KEYS: readonly (readonly [number, number])[] = [
  [-2.145, 0.585], [-2.06, 0.5], [-1.97, 0.405], [-1.85, 0.355], [-1.65, 0.315], [-1.0, 0.3],
  [0, 0.295], [1.0, 0.3], [1.75, 0.315], [1.95, 0.35], [2.08, 0.41], [2.16, 0.47],
];
// half cross-section from bottom centre to top centre: [x fraction of half-width, y fraction of height].
// Extra points around y≈0.6–0.74 form a door character line under the shoulder (no longer a plain wall).
const HERO_SECTION: readonly (readonly [number, number])[] = [
  [0.0, 0.0], [0.55, 0.0], [0.86, 0.05], [0.97, 0.2], [1.0, 0.46],
  [0.978, 0.6], [0.952, 0.66], [0.982, 0.74], [0.955, 0.83], [0.87, 0.905],
  [0.54, 0.955], [0.0, 1.0],
];

/** Hero hull half-width at station z: coupe plan with rear haunches, door waist and narrower nose. */
function heroHalfWidth(z: number): number {
  const haunch = 1 + 0.10 * Math.exp(-((z + 1.32) ** 2) / (2 * 0.6 ** 2));
  const waist = 1 - 0.03 * Math.exp(-((z - 0.05) ** 2) / (2 * 0.7 ** 2)) - 0.025 * Math.exp(-((z - 1.25) ** 2) / (2 * 0.55 ** 2));
  return 0.81 * (1 - 0.115 * THREE.MathUtils.smoothstep(Math.abs(z), 1.38, 2.14)) * haunch * waist;
}

/** Sculpted rear shoulder: upper body tucks in over the haunch while the lower flank stays wide. */
function heroShoulderTuck(yFrac: number, z: number): number {
  const upper = THREE.MathUtils.smoothstep(yFrac, 0.55, 0.95);
  const quarter = Math.exp(-((z + 1.15) ** 2) / (2 * 0.55 ** 2));
  return 1 - 0.085 * upper * quarter;
}

/** Height of the hero hull's crowned top surface at (x, z), following the same section as the loft. */
export function heroDeckY(x: number, z: number): number {
  const yB = keyLerp(HERO_BOTTOM_KEYS, z);
  const H = keyLerp(HERO_TOP_KEYS, z) - yB;
  const W = heroHalfWidth(z);
  // top run of the section, centre → shoulder
  const top = HERO_SECTION.slice(8).reverse();
  const xs = top.map(([fx, fy]) => fx * W * heroShoulderTuck(fy, z));
  const ax = Math.abs(x);
  for (let i = 0; i < top.length - 1; i++) {
    if (ax <= xs[i + 1]) {
      const t = (ax - xs[i]) / Math.max(1e-6, xs[i + 1] - xs[i]);
      return yB + (top[i][1] + (top[i + 1][1] - top[i][1]) * t) * H;
    }
  }
  return yB + top[top.length - 1][1] * H;
}

/** Outer x (≥ 0) of the lofted body side at height y and station z (lower-to-upper side run of the section). */
export function heroSideX(y: number, z: number): number {
  const yB = keyLerp(HERO_BOTTOM_KEYS, z);
  const H = keyLerp(HERO_TOP_KEYS, z) - yB;
  const W = heroHalfWidth(z);
  const f = THREE.MathUtils.clamp((y - yB) / H, 0, 1);
  for (let i = 0; i < HERO_SECTION.length - 1; i++) {
    const [x0, y0] = HERO_SECTION[i];
    const [x1, y1] = HERO_SECTION[i + 1];
    if (f <= y1 && y1 > y0) {
      const t = (f - y0) / (y1 - y0);
      const yf = y0 + (y1 - y0) * t;
      return (x0 + (x1 - x0) * t) * W * heroShoulderTuck(yf, z);
    }
  }
  return 0;
}

/**
 * Door roundel decal that wraps the curved body side (a flat plane floated off the tumblehome).
 * Centred at (zc, yc), square `size`, lifted `lift` metres off the paint; uv laid out so the number
 * reads correctly from outside on either side.
 */
export function heroSideDecalGeometry(side: 1 | -1, zc: number, yc: number, size: number, lift = 0.006): THREE.BufferGeometry {
  const n = 10;
  const rows = 40; // shorter vertical chords keep the decal above the door crease
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let iv = 0; iv <= rows; iv++) {
    for (let iu = 0; iu <= n; iu++) {
      const u = iu / n, v = iv / rows;
      // +x side: number reads with u running toward −z; −x side: toward +z
      const z = zc + side * (0.5 - u) * size;
      const y = yc + (v - 0.5) * size;
      pos.push(side * (heroSideX(y, z) + lift), y, z);
      uv.push(u, v);
    }
  }
  for (let iv = 0; iv < rows; iv++) {
    for (let iu = 0; iu < n; iu++) {
      const a = iv * (n + 1) + iu, b = a + 1, c = a + n + 1, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Sweep four painted arch lips and their open-bottom liners in car space, batched by material. */
export function heroWheelArchGeometry(): { lip: THREE.BufferGeometry; liner: THREE.BufferGeometry } {
  const { lipRadius, backX } = HERO_WHEEL_FIT;
  const segments = 48;
  const lipPos: number[] = [], lipIdx: number[] = [], colors: number[] = [];
  const linerPos: number[] = [], linerIdx: number[] = [];
  // Start inside the loft, roll out to the bead, then turn back into the well.
  const profile = [[0.49, 0], [0.465, 0.25], [0.44, 0.69], [0.42, 1], [lipRadius, 0.94]];
  for (const side of [-1, 1]) {
    const triangle = (idx: number[], a: number, b: number, c: number): void => {
      if (side > 0) idx.push(a, b, c);
      else idx.push(a, c, b);
    };
    const strip = (idx: number[], outer: number, inner: number): void => {
      for (let i = 0; i < segments; i++) {
        const a = outer + i, c = inner + i;
        triangle(idx, a, c, a + 1);
        triangle(idx, a + 1, c, c + 1);
      }
    };
    for (const axle of [FRONT_Z, REAR_Z]) {
      const track = axle === FRONT_Z ? HERO_WHEEL_FIT.frontX : HERO_WHEEL_FIT.rearX;
      for (const [rowIndex, [r, blend]] of profile.entries()) {
        const row = lipPos.length / 3;
        for (let i = 0; i <= segments; i++) {
          const angle = (Math.PI + 0.26) * i / segments - 0.13;
          const y = WHEEL_RADIUS + r * Math.sin(angle);
          const z = axle + r * Math.cos(angle);
          const rocker = keyLerp(HERO_BOTTOM_KEYS, z);
          const fade = THREE.MathUtils.smoothstep(y - rocker, 0, 0.15);
          const sideX = heroSideX(y, z);
          const bead = THREE.MathUtils.lerp(sideX, track + 0.19, fade);
          const x = THREE.MathUtils.lerp(sideX - 0.02, bead, blend);
          lipPos.push(side * x, y, z);
          const shade = 0.66 + 0.32 * THREE.MathUtils.smoothstep(y, 0.3, 0.75);
          colors.push(shade, shade, shade);
        }
        if (rowIndex > 0) strip(lipIdx, row - segments - 1, row);
      }
      // Reuse the exact painted edge so no daylight can leak through the join.
      const edge = lipPos.slice(-3 * (segments + 1));
      const mouth = linerPos.length / 3;
      linerPos.push(...edge);
      const back = linerPos.length / 3;
      for (let i = 0; i < edge.length; i += 3) linerPos.push(side * backX, edge[i + 1], edge[i + 2]);
      strip(linerIdx, mouth, back);
      const centre = linerPos.length / 3;
      linerPos.push(side * backX, WHEEL_RADIUS, axle);
      for (let i = 0; i < segments; i++) triangle(linerIdx, centre, back + i + 1, back + i);
    }
  }
  const geometry = (positions: number[], indices: number[]): THREE.BufferGeometry => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    g.setIndex(indices);
    g.computeVertexNormals();
    return g;
  };
  const lip = geometry(lipPos, lipIdx);
  lip.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  return { lip, liner: geometry(linerPos, linerIdx) };
}

export function heroHullGeometry(): THREE.BufferGeometry {
  const topKeys = HERO_TOP_KEYS;
  const bottomKeys = HERO_BOTTOM_KEYS;
  const section = HERO_SECTION;
  const stations = [
    -2.145, -2.11, -2.06, -1.99, -1.9, -1.78, -1.62, -1.45, -1.26, -1.05, -0.78,
    -0.48, -0.15, 0.2, 0.55, 0.9, 1.22, 1.55, 1.82, 2.02, 2.12, 2.16,
  ];
  const N = section.length * 2 - 2; // 22 ring points (centres shared)
  const pos: number[] = [];
  const col: number[] = [];
  // Vertex shade: road grime/occlusion darkens the rocker, a soft shadow band sits under the door
  // character line, and faint panel-to-panel drift breaks the even paint.
  const shadeAt = (x: number, y: number, z: number, frac = 1): number => {
    const low = 1 - THREE.MathUtils.smoothstep(y, 0.3, 0.66);
    const drift = 0.022 * Math.sin(z * 2.7 + x * 4.3) + 0.012 * Math.sin(z * 7.3);
    const crease = -0.075 * Math.exp(-((frac - 0.6) ** 2) / (2 * 0.03 ** 2));
    return THREE.MathUtils.clamp(0.99 - 0.36 * low + drift + crease, 0.5, 1);
  };
  for (const z of stations) {
    const yB = keyLerp(bottomKeys, z);
    const yT = keyLerp(topKeys, z);
    const H = yT - yB;
    const W = heroHalfWidth(z);
    for (let k = 0; k < N; k++) {
      const half = section[k < section.length ? k : section.length * 2 - 2 - k];
      const side = k < section.length ? 1 : -1;
      const px = side * half[0] * W * heroShoulderTuck(half[1], z);
      const py = yB + half[1] * H;
      pos.push(px, py, z);
      const s = shadeAt(px, py, z, half[1]);
      col.push(s, s, s);
    }
  }
  const idx: number[] = [];
  const ring = (i: number, j: number): number => i * N + (j % N);
  for (let i = 0; i < stations.length - 1; i++) {
    for (let j = 0; j < N; j++) {
      const a = ring(i, j), b = ring(i, j + 1), c = ring(i + 1, j), d = ring(i + 1, j + 1);
      idx.push(a, b, c, b, d, c);
    }
  }
  // flat-ish end caps share rim vertices so the bevel rounds naturally into rear fascia / nose
  const rearCenter = pos.length / 3;
  const ry = (keyLerp(bottomKeys, stations[0]) + keyLerp(topKeys, stations[0])) / 2;
  pos.push(0, ry, stations[0]);
  col.push(shadeAt(0, ry, stations[0]), shadeAt(0, ry, stations[0]), shadeAt(0, ry, stations[0]));
  const frontCenter = pos.length / 3;
  const lastStation = stations[stations.length - 1];
  const fy = (keyLerp(bottomKeys, lastStation) + keyLerp(topKeys, lastStation)) / 2;
  pos.push(0, fy, lastStation);
  col.push(shadeAt(0, fy, lastStation), shadeAt(0, fy, lastStation), shadeAt(0, fy, lastStation));
  const lastRing = (stations.length - 1) * N;
  for (let j = 0; j < N; j++) {
    const j2 = (j + 1) % N;
    idx.push(rearCenter, j2, j);
    idx.push(frontCenter, lastRing + j, lastRing + j2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * Hero-only greenhouse: rear glass and windscreen are tessellated, crowned and slightly bowed
 * panels that plug into the lofted deck crown and roof; side windows stay flush with the pillars.
 */
export const HERO_CABIN = {
  xB: 0.77, xT: 0.54, yB: 0.945, yT: 1.33,
  zBF: 0.6, zBR: -1.3, zTF: 0.14, zTR: -0.64,
} as const;
const CABIN_XB = HERO_CABIN.xB;
const CABIN_XT = HERO_CABIN.xT;
const CABIN_YB = HERO_CABIN.yB;
const CABIN_YT = HERO_CABIN.yT;
const CABIN_ZBF = HERO_CABIN.zBF;
const CABIN_ZBR = HERO_CABIN.zBR;
const CABIN_ZTF = HERO_CABIN.zTF;
const CABIN_ZTR = HERO_CABIN.zTR;
// Outward normal of the raked rear glass (rearward and up), used to lift the reflection overlay.
const REAR_GLASS_NORMAL: [number, number, number] = [0, 0.865, -0.505];
const REFLECTION_OFFSET = 0.004;

/** Point on the hero's bowed rear glass; u runs left->right, v top->bottom. */
function rearGlassPoint(u: number, v: number): [number, number, number] {
  const s = 1 - 2 * u;
  const width = CABIN_XB + (CABIN_XT - CABIN_XB) * v;
  const crown = (0.05 + (0.014 - 0.05) * v) * (1 - s * s);
  return [
    s * width,
    CABIN_YB + (CABIN_YT - CABIN_YB) * v + crown,
    CABIN_ZBR + (CABIN_ZTR - CABIN_ZBR) * v - 0.045 * (1 - s * s) * Math.sin(Math.PI * v),
  ];
}

/** Thin overlay hugging the outside of the hero rear glass, with uv for the dusk reflection map. */
export function heroRearGlassReflectionGeometry(): THREE.BufferGeometry {
  const nu = 10;
  const nv = 5;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let iv = 0; iv <= nv; iv++) {
    for (let iu = 0; iu <= nu; iu++) {
      const [x, y, z] = rearGlassPoint(iu / nu, iv / nv);
      pos.push(
        x + REAR_GLASS_NORMAL[0] * REFLECTION_OFFSET,
        y + REAR_GLASS_NORMAL[1] * REFLECTION_OFFSET,
        z + REAR_GLASS_NORMAL[2] * REFLECTION_OFFSET,
      );
      uv.push(iu / nu, iv / nv);
    }
  }
  for (let iv = 0; iv < nv; iv++) {
    for (let iu = 0; iu < nu; iu++) {
      const a = iv * (nu + 1) + iu;
      const b = a + 1;
      const c = a + nu + 1;
      const d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Body-colour C-pillar sail panel closing the rear corner of the side glass into a tapered quarter window. */
export function heroQuarterGeometry(side: 1 | -1): THREE.BufferGeometry {
  const { xB, xT, yB, yT, zBR, zTR } = HERO_CABIN;
  const frontZ = zTR - 0.36;
  const pts = [
    side * (xB + 0.006), yB, frontZ,
    side * (xB + 0.006), yB, zBR,
    side * (xT + 0.006), yT + 0.002, zTR,
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  g.setIndex(side > 0 ? [0, 1, 2] : [0, 2, 1]);
  g.computeVertexNormals();
  return g;
}

export function heroCabinGeometry(): THREE.BufferGeometry {
  const xB = CABIN_XB, xT = CABIN_XT, yB = CABIN_YB, yT = CABIN_YT;
  const zBF = CABIN_ZBF, zBR = CABIN_ZBR, zTF = CABIN_ZTF, zTR = CABIN_ZTR;
  const pos: number[] = [];
  const idx: number[] = [];
  const addGrid = (nu: number, nv: number, fn: (u: number, v: number) => [number, number, number]): void => {
    const base = pos.length / 3;
    for (let iv = 0; iv <= nv; iv++) {
      for (let iu = 0; iu <= nu; iu++) pos.push(...fn(iu / nu, iv / nv));
    }
    for (let iv = 0; iv < nv; iv++) {
      for (let iu = 0; iu < nu; iu++) {
        const a = base + iv * (nu + 1) + iu, b = a + 1, c = base + (iv + 1) * (nu + 1) + iu, d = c + 1;
        idx.push(a, b, c, b, d, c);
      }
    }
  };
  // rear glass: bottom edge mirrors trunk crown, centre bows back for a real reflection roll
  addGrid(10, 5, (u, v) => rearGlassPoint(u, v));
  // windscreen: shallow crown matching the hood/screen base, slight forward bow
  addGrid(10, 5, (u, v) => {
    const s = 2 * u - 1;
    const width = xB + (xT - xB) * v;
    const crown = (0.032 + (0.016 - 0.032) * v) * (1 - s * s);
    return [
      s * width,
      yB + (yT - yB) * v + crown,
      zBF + (zTF - zBF) * v + 0.018 * (1 - s * s) * Math.sin(Math.PI * v),
    ];
  });
  const addQuad = (a: [number, number, number], b: [number, number, number], c: [number, number, number], d: [number, number, number]): void => {
    const base = pos.length / 3;
    pos.push(...a, ...b, ...c, ...d);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  addQuad([xB, yB, zBF], [xB, yB, zBR], [xT, yT, zTR], [xT, yT, zTF]);
  addQuad([-xB, yB, zBR], [-xB, yB, zBF], [-xT, yT, zTF], [-xT, yT, zTR]);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * Hero ducktail spoiler: the trunk lid itself kicks up into a sculpted lip, following the deck crown and
 * sweeping down into the quarters at its ends, instead of a box wing standing on posts.
 */
export const DUCKTAIL_SPAN = 0.64;
export const DUCKTAIL_LIFT = 0.085;
const DUCKTAIL_GAP = 0.005;
export function heroDucktailGeometry(): THREE.BufferGeometry {
  // rows sit on hull stations so the flush leading edge tracks the lofted deck faces
  const rows = [-1.62, -1.7, -1.78, -1.84, -1.9, -1.95, -1.99, -2.03];
  const zL = rows[0], zT = rows[rows.length - 1];
  const nu = 24;
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const liftAt = (x: number, z: number): number => {
    const t = (zL - z) / (zL - zT);
    const ends = 1 - THREE.MathUtils.smoothstep(Math.abs(x), 0.4, DUCKTAIL_SPAN);
    return DUCKTAIL_LIFT * t ** 1.7 * ends;
  };
  const xAt = (iu: number): number => (2 * iu / nu - 1) * DUCKTAIL_SPAN;
  // top skin
  for (const z of rows) {
    for (let iu = 0; iu <= nu; iu++) {
      const x = xAt(iu);
      pos.push(x, heroDeckY(x, z) + DUCKTAIL_GAP + liftAt(x, z), z);
      const t = (zL - z) / (zL - zT);
      const s = 0.985 - 0.05 * t; // slight self-shadow toward the raised lip
      col.push(s, s, s);
    }
  }
  for (let iv = 0; iv < rows.length - 1; iv++) {
    for (let iu = 0; iu < nu; iu++) {
      const a = iv * (nu + 1) + iu, b = a + 1, c = a + nu + 1, d = c + 1;
      idx.push(a, b, c, b, d, c); // upward-facing (same winding as the hull loft)
    }
  }
  // trailing face: closes the kicked-up lip down to the deck, darker as it faces the road
  const base = pos.length / 3;
  for (let iu = 0; iu <= nu; iu++) {
    const x = xAt(iu);
    const yDeck = heroDeckY(x, zT) + DUCKTAIL_GAP;
    pos.push(x, yDeck + liftAt(x, zT), zT, x, yDeck - 0.012, zT);
    col.push(0.8, 0.8, 0.8, 0.6, 0.6, 0.6);
  }
  for (let iu = 0; iu < nu; iu++) {
    const a = base + iu * 2, b = a + 1, c = a + 2, d = a + 3;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * Hero-only lofted roof: crowned/tumblehome shell that tapers narrower toward the windscreen header
 * and rounds down into the pillars, replacing the shared rounded-box roof slab.
 */
export function heroRoofGeometry(): THREE.BufferGeometry {
  const stations = [-0.69, -0.62, -0.5, -0.34, -0.16, 0.02, 0.11, 0.17, 0.2];
  // half profile bottom-centre → edge → top-centre: [x fraction, y fraction]
  const profile: readonly (readonly [number, number])[] = [
    [0.0, -1.0], [0.58, -0.92], [0.9, -0.5], [1.0, 0.0],
    [0.93, 0.48], [0.6, 0.9], [0.0, 1.0],
  ];
  const N = profile.length * 2 - 2; // 12 ring points
  const pos: number[] = [];
  const col: number[] = [];
  for (const z of stations) {
    const t = (z + 0.69) / 0.89; // 0 rear → 1 windscreen header
    const W = 0.57 - 0.025 * THREE.MathUtils.smoothstep(t, 0.45, 1);
    const yc = 1.348 - 0.01 * THREE.MathUtils.smoothstep(t, 0.6, 1);
    const H = 0.036;
    for (let k = 0; k < N; k++) {
      const half = profile[k < profile.length ? k : profile.length * 2 - 2 - k];
      const side = k < profile.length ? 1 : -1;
      pos.push(side * half[0] * W, yc + half[1] * H, z);
      // Roof top stays clean, the flanks under the rails pick up a little ambient occlusion.
      const flank = 1 - THREE.MathUtils.smoothstep(half[1], -0.2, 0.6);
      const s = THREE.MathUtils.clamp(0.985 - 0.12 * flank, 0.7, 1);
      col.push(s, s, s);
    }
  }
  const idx: number[] = [];
  const ring = (i: number, j: number): number => i * N + (j % N);
  for (let i = 0; i < stations.length - 1; i++) {
    for (let j = 0; j < N; j++) {
      const a = ring(i, j), b = ring(i, j + 1), c = ring(i + 1, j), d = ring(i + 1, j + 1);
      idx.push(a, b, c, b, d, c);
    }
  }
  const rearCenter = pos.length / 3;
  pos.push(0, 1.348, stations[0]);
  col.push(0.985, 0.985, 0.985);
  const frontCenter = pos.length / 3;
  pos.push(0, 1.338, stations[stations.length - 1]);
  col.push(0.985, 0.985, 0.985);
  const lastRing = (stations.length - 1) * N;
  for (let j = 0; j < N; j++) {
    const j2 = (j + 1) % N;
    idx.push(rearCenter, j2, j);
    idx.push(frontCenter, lastRing + j, lastRing + j2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Tinted greenhouse: sloped windscreen, rear glass and both side windows as one prism. */
export function cabinGeometry(): THREE.BufferGeometry {
  const xB = 0.77;
  const xT = 0.515;
  const yB = 0.945;
  const yT = 1.37;
  const zBF = 0.6;
  const zBR = -1.26;
  const zTF = 0.2;
  const zTR = -0.74;
  const P = (x: number, y: number, z: number): [number, number, number] => [x, y, z];
  const quads: [number, number, number][][] = [
    [P(-xB, yB, zBF), P(xB, yB, zBF), P(xT, yT, zTF), P(-xT, yT, zTF)], // windscreen
    [P(xB, yB, zBR), P(-xB, yB, zBR), P(-xT, yT, zTR), P(xT, yT, zTR)], // rear glass
    [P(xB, yB, zBF), P(xB, yB, zBR), P(xT, yT, zTR), P(xT, yT, zTF)], // right side glass (+x)
    [P(-xB, yB, zBR), P(-xB, yB, zBF), P(-xT, yT, zTF), P(-xT, yT, zTR)], // left side glass (-x)
  ];
  const pos: number[] = [];
  for (const [a, b, c, d] of quads) {
    pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

function makeWheel(side: 1 | -1, shared: Shared): { pivot: THREE.Group; spin: THREE.Group } {
  const pivot = new THREE.Group();
  const spin = new THREE.Group();
  pivot.add(spin);
  const tireGeo = new THREE.CylinderGeometry(WHEEL_RADIUS, WHEEL_RADIUS, HERO_WHEEL_FIT.width, 48);
  tireGeo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, shared.tire);
  tire.castShadow = true;
  spin.add(tire);
  // Matte sidewall ring on the outer face so the tyre reads as rubber, not a dark block.
  const sidewallGeo = new THREE.RingGeometry(WHEEL_RADIUS * 0.63, WHEEL_RADIUS * 0.985, 32);
  const sidewall = new THREE.Mesh(sidewallGeo, shared.sidewall);
  sidewall.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
  sidewall.position.x = side * 0.1365;
  spin.add(sidewall);

  const rim = new THREE.Mesh(shared.rimGeo, shared.rim);
  rim.position.x = side * 0.143;
  spin.add(rim);
  const hub = new THREE.Mesh(shared.hubGeo, shared.darkMetal);
  hub.position.x = side * 0.149;
  spin.add(hub);
  for (let k = 0; k < 5; k++) {
    const spoke = new THREE.Mesh(shared.spokeGeo, shared.rim);
    spoke.position.x = side * 0.15;
    spoke.rotation.x = (k / 5) * Math.PI * 2;
    spin.add(spoke);
  }
  const disc = new THREE.Mesh(shared.brakeDiscGeo, shared.brakeSteel);
  disc.position.x = side * 0.139;
  spin.add(disc);
  return { pivot, spin };
}


export const HERO_COCKPIT = {
  dash: { at: [0, 1.0, 0.31], size: [1.22, 0.1, 0.24] },
  seatBack: { at: [0.36, 1.035, -0.2], size: [0.39, 0.4, 0.13], tilt: -0.12 },
  seatBase: { at: [0.36, 0.985, -0.05], size: [0.39, 0.12, 0.42] },
  headrest: { at: [0.36, 1.235, -0.25], size: [0.25, 0.13, 0.11], tilt: -0.12 },
  bench: { at: [0, 1.04, -0.82], size: [1.12, 0.26, 0.12], tilt: 0.12 },
  steering: { at: [0.34, 1.1, 0.22], radius: 0.13, tube: 0.02, tilt: -0.42 },
} as const;

interface Shared {
  glass: THREE.Material;
  heroGlass: THREE.Material;
  heroGlassReflection: THREE.Material;
  mirrorGlass: THREE.Material;
  cockpit: THREE.Material;
  seat: THREE.Material;
  dashGeo: THREE.BufferGeometry;
  seatBackGeo: THREE.BufferGeometry;
  seatBaseGeo: THREE.BufferGeometry;
  headrestGeo: THREE.BufferGeometry;
  benchGeo: THREE.BufferGeometry;
  steeringGeo: THREE.BufferGeometry;
  fascia: THREE.Material;
  black: THREE.Material;
  tire: THREE.Material;
  sidewall: THREE.Material;
  rim: THREE.Material;
  darkMetal: THREE.Material;
  headlight: THREE.Material;
  accentChrome: THREE.Material;
  rimGeo: THREE.TorusGeometry;
  hubGeo: THREE.CylinderGeometry;
  brakeSteel: THREE.Material;
  spokeGeo: THREE.BufferGeometry;
  brakeDiscGeo: THREE.CylinderGeometry;
  hull: THREE.BufferGeometry;
  heroHull: THREE.BufferGeometry;
  cabin: THREE.BufferGeometry;
  heroCabin: THREE.BufferGeometry;
  heroReflection: THREE.BufferGeometry;
  heroQuarterR: THREE.BufferGeometry;
  heroQuarterL: THREE.BufferGeometry;
  roof: THREE.BufferGeometry;
  heroRoof: THREE.BufferGeometry;
  wing: THREE.BufferGeometry;
  heroDucktail: THREE.BufferGeometry;
  heroValance: THREE.BufferGeometry;
  roundelR: THREE.BufferGeometry;
  roundelL: THREE.BufferGeometry;
  grilleGeo: THREE.BufferGeometry;
  grilleSurroundGeo: THREE.BufferGeometry;
  intakeGeo: THREE.BufferGeometry;
  headlightHousingGeo: THREE.BufferGeometry;
  headlightLensGeo: THREE.BufferGeometry;
  tailBackGeo: THREE.BufferGeometry;
  tailRingGeo: THREE.BufferGeometry;
  tailCoreGeo: THREE.BufferGeometry;
  wells: ReturnType<typeof heroWheelArchGeometry>;
  wellLiner: THREE.Material;
  shadow: THREE.Material;
  poolTex: THREE.Texture;
}

function makeShared(): Shared {
  const black = new THREE.MeshStandardNodeMaterial({ color: 0x0c0e11, roughness: 0.62, metalness: 0.12 });
  const spokeGeo = new RoundedBoxGeometry(0.016, 0.424, 0.025, 1, 0.006);
  const brakeDiscGeo = new THREE.CylinderGeometry(0.172, 0.172, 0.005, 40);
  brakeDiscGeo.rotateZ(Math.PI / 2);
  // Valance pose baked into car space so it samples the same spray field as the hull; white vertex
  // colours because the shell paint is vertexColors.
  const heroValance = new RoundedBoxGeometry(1.5, 0.24, 0.26, 3, 0.065).rotateX(0.17).translate(0, 0.5, -2.06);
  heroValance.setAttribute("color", new THREE.BufferAttribute(new Float32Array(heroValance.getAttribute("position").count * 3).fill(1), 3));
  return {
    glass: new THREE.MeshPhysicalNodeMaterial({
      color: 0x152430,
      roughness: 0.14,
      metalness: 0.06,
      clearcoat: 0.65,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.8,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
      side: THREE.FrontSide,
    }),
    heroGlass: new THREE.MeshPhysicalNodeMaterial({
      // Tinted translucent glazing: sky/environment sheen over the dark cockpit (no solid-black shell).
      color: 0x1b2f41,
      roughness: 0.055,
      metalness: 0.04,
      clearcoat: 1,
      clearcoatRoughness: 0.025,
      envMapIntensity: 2.6,
      transparent: true,
      opacity: 0.84,
      depthWrite: false,
      side: THREE.FrontSide,
    }),
    heroGlassReflection: new THREE.MeshBasicNodeMaterial({
      map: makeGlassReflectionTexture(),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0.36,
      toneMapped: true,
    }),
    mirrorGlass: new THREE.MeshPhysicalNodeMaterial({
      color: 0x243d50,
      roughness: 0.06,
      metalness: 0.72,
      envMapIntensity: 1.9,
    }),
    cockpit: new THREE.MeshStandardNodeMaterial({ color: 0x2d3340, roughness: 0.72, metalness: 0.1 }),
    seat: new THREE.MeshStandardNodeMaterial({ color: 0x5a5465, roughness: 0.78, metalness: 0.03 }),
    dashGeo: new RoundedBoxGeometry(...HERO_COCKPIT.dash.size, 2, 0.04),
    seatBackGeo: new RoundedBoxGeometry(...HERO_COCKPIT.seatBack.size, 2, 0.055),
    seatBaseGeo: new RoundedBoxGeometry(...HERO_COCKPIT.seatBase.size, 2, 0.04),
    headrestGeo: new RoundedBoxGeometry(...HERO_COCKPIT.headrest.size, 2, 0.045),
    benchGeo: new RoundedBoxGeometry(...HERO_COCKPIT.bench.size, 2, 0.045),
    steeringGeo: new THREE.TorusGeometry(HERO_COCKPIT.steering.radius, HERO_COCKPIT.steering.tube, 8, 24),
    fascia: new THREE.MeshStandardNodeMaterial({ color: 0x282631, roughness: 0.41, metalness: 0.22 }),
    black,
    tire: new THREE.MeshStandardNodeMaterial({ color: 0xffffff, map: makeTyreTexture(), roughness: 0.9, metalness: 0.0 }),
    sidewall: new THREE.MeshStandardNodeMaterial({ color: 0x23262a, roughness: 0.84, metalness: 0.0 }),
    rim: new THREE.MeshStandardNodeMaterial({ color: 0x747c89, roughness: 0.27, metalness: 0.9, envMapIntensity: 1.35 }),
    darkMetal: new THREE.MeshStandardNodeMaterial({ color: 0x1b1e22, roughness: 0.42, metalness: 0.8 }),
    headlight: new THREE.MeshStandardNodeMaterial({ color: 0xfff0d8, emissive: 0xffd9a8, emissiveIntensity: 2.6, roughness: 0.3, metalness: 0.15 }),
    accentChrome: new THREE.MeshStandardNodeMaterial({ color: 0xe9e4d6, roughness: 0.22, metalness: 0.85 }),
    rimGeo: new THREE.TorusGeometry(0.218, 0.012, 8, 48).rotateY(Math.PI / 2),
    hubGeo: new THREE.CylinderGeometry(0.052, 0.052, 0.022, 24).rotateZ(Math.PI / 2),
    brakeSteel: new THREE.MeshStandardNodeMaterial({ color: 0x555963, metalness: 0.65, roughness: 0.53 }),
    spokeGeo,
    brakeDiscGeo,
    hull: hullGeometry(),
    heroHull: heroHullGeometry(),
    cabin: cabinGeometry(),
    heroCabin: heroCabinGeometry(),
    heroReflection: heroRearGlassReflectionGeometry(),
    heroQuarterR: heroQuarterGeometry(1),
    heroQuarterL: heroQuarterGeometry(-1),
    roof: new RoundedBoxGeometry(1.07, 0.09, 1.0, 2, 0.041),
    heroRoof: heroRoofGeometry(),
    wing: new RoundedBoxGeometry(1.72, 0.065, 0.36, 2, 0.03),
    heroDucktail: heroDucktailGeometry(),
    heroValance,
    roundelR: heroSideDecalGeometry(1, -0.14, 0.66, 0.44),
    roundelL: heroSideDecalGeometry(-1, -0.14, 0.66, 0.44),
    // R26 GT-style fascia: wide black grille with a dark frame and paired side intakes.
    grilleSurroundGeo: new RoundedBoxGeometry(0.82, 0.24, 0.05, 2, 0.032),
    grilleGeo: new RoundedBoxGeometry(0.74, 0.19, 0.065, 2, 0.028),
    intakeGeo: new RoundedBoxGeometry(0.14, 0.16, 0.06, 2, 0.022),
    headlightHousingGeo: new RoundedBoxGeometry(0.36, 0.05, 0.06, 2, 0.018),
    headlightLensGeo: new RoundedBoxGeometry(0.3, 0.032, 0.045, 2, 0.014),
    // R26 quad round tail lamps: dark backing, glowing ring and centre.
    tailBackGeo: new THREE.CircleGeometry(0.068, 24).rotateY(Math.PI),
    tailRingGeo: new THREE.TorusGeometry(0.06, 0.018, 8, 28),
    tailCoreGeo: new THREE.CircleGeometry(0.026, 18).rotateY(Math.PI),
    wells: heroWheelArchGeometry(),
    wellLiner: new THREE.MeshStandardNodeMaterial({ color: 0x101216, roughness: 0.96 }),
    shadow: new THREE.MeshBasicNodeMaterial({
      map: makeShadowBlobTexture(SHADOW_WIDTH, SHADOW_LENGTH, (HERO_WHEEL_FIT.frontX + HERO_WHEEL_FIT.rearX) / 2, FRONT_Z, REAR_Z),
      transparent: true,
      depthWrite: false,
      color: 0x000000,
      toneMapped: false,
    }),
    poolTex: makeLightPoolTexture(),
  };
}

/**
 * Lofted-shell paint in car space (no UVs on the lofted meshes), R19:
 * - hood/roof accent stripes painted into the crowned surface (were floating box slabs);
 * - hood, door and trunk shut-lines as thin dark, rougher grooves, AA-faded by fwidth;
 * - road spray/grime on the rockers behind each axle and across the rear valance;
 * - broad panel-scale roughness drift, a sharper clean upper clearcoat.
 * Only meshes whose vertices are already in car space (hull, roof, ducktail, valance) may use it.
 */
export const HERO_PAINT = {
  roughness: 0.34,
  clearcoat: 0.74,
  clearcoatRoughness: 0.18,
  panelScale: 2.3,
  panelAmp: 0.06,
  grainScale: 18,
  grainAmp: 0.02,
} as const;
function applyHeroPaintNodes(mat: THREE.MeshPhysicalNodeMaterial, accentHex: number): void {
  const { x, y, z } = positionLocal;
  const ax = abs(x);
  type N = THREE.Node<"float">;
  const fill = (d: N) => {
    const aa = clamp(fwidth(d).mul(0.55), 0.002, 0.05);
    return smoothstep(aa.negate(), aa, d).oneMinus();
  };
  const cut = (d: N) => {
    const aa = clamp(fwidth(d).mul(0.55), 0.002, 0.08);
    return smoothstep(aa.negate(), aa, d.add(0.005)).sub(smoothstep(aa.negate(), aa, d.sub(0.005)));
  };
  // painted accent stripes
  const hood = fill(max(ax.sub(0.17), abs(z.sub(1.25)).sub(0.58))).mul(smoothstep(0.76, 0.79, y));
  const roof = fill(max(ax.sub(0.18), abs(z.add(0.27)).sub(0.48))).mul(smoothstep(1.3, 1.32, y));
  const stripe = max(hood, roof);
  // R26 GT-style hood vents and front-fender gills, recessed dark in the paint nodes (no floating boxes).
  const ventSlit = (xc: number) => fill(max(abs(ax.sub(xc).add(z.sub(1.35).mul(0.14))).sub(0.022), abs(z.sub(1.35)).sub(0.16)));
  const hoodVent = max(ventSlit(0.26), ventSlit(0.36)).mul(smoothstep(0.72, 0.78, y));
  const sideSlit = (zc: number) => fill(max(abs(z.sub(zc).add(y.sub(0.64).mul(0.3))).sub(0.016), abs(y.sub(0.64)).sub(0.085)));
  const sideVent = max(max(sideSlit(0.79), sideSlit(0.825)), sideSlit(0.86)).mul(smoothstep(0.66, 0.72, ax));
  const vents = max(hoodVent, sideVent);
  const { r, g, b } = new THREE.Color(accentHex);
  const accent = uniform(new THREE.Vector3(r, g, b));
  // shut-lines
  const doorY = y.sub(0.68);
  const doorZ = z.sub(0.08).sub(doorY.mul(0.13));
  const door = cut(max(abs(doorZ).sub(0.56), abs(doorY).sub(0.225))).mul(smoothstep(0.66, 0.73, ax));
  const hoodWidth = mix(0.57, 0.47, smoothstep(0.68, 1.96, z));
  const hoodGap = cut(max(ax.sub(hoodWidth), abs(z.sub(1.32)).sub(0.64))).mul(smoothstep(0.7, 0.78, y));
  const trunk = cut(max(ax.sub(0.55), abs(z.add(1.71)).sub(0.35)))
    .mul(smoothstep(0.79, 0.88, y))
    .mul(smoothstep(1.12, 1.15, y).oneMinus());
  const seam = max(door, hoodGap, trunk);
  // road spray / grime
  const panel = mx_noise_float(positionLocal.mul(HERO_PAINT.panelScale));
  const grain = mx_noise_float(positionLocal.mul(vec3(1.3, 1.8, 0.55)).mul(HERO_PAINT.grainScale));
  const flank = smoothstep(0.54, 0.76, ax);
  const frontWake = smoothstep(0.18, 0.59, z).mul(smoothstep(0.98, FRONT_Z, z).oneMinus());
  const rearWake = smoothstep(REAR_Z - 0.48, REAR_Z, z).oneMinus();
  const low = smoothstep(0.38, 0.73, y.add(panel.mul(0.13))).oneMinus();
  const load = max(frontWake, rearWake).mul(flank).mul(0.52).add(rearWake.mul(0.28)).add(0.2);
  const dirt = clamp(low.mul(load).mul(grain.mul(0.52).add(0.85)), 0, 0.72);

  const paint = mix(materialColor.rgb, accent, stripe);
  const painted = mix(paint, vec3(0.075, 0.052, 0.033), dirt).mul(seam.mul(0.68).oneMinus());
  mat.colorNode = mix(painted, vec3(0.018, 0.022, 0.028), vents);
  mat.metalnessNode = mix(mix(mix(materialMetalness, 0.14, stripe), 0.08, dirt), 0.25, vents);
  mat.roughness = HERO_PAINT.roughness;
  mat.clearcoat = HERO_PAINT.clearcoat;
  mat.clearcoatRoughness = HERO_PAINT.clearcoatRoughness;
  mat.roughnessNode = clamp(
    materialRoughness.add(panel.mul(HERO_PAINT.panelAmp)).add(seam.mul(0.22)).add(dirt.mul(0.38)).add(vents.mul(0.12)),
    0.2,
    0.78,
  );
  mat.clearcoatNode = materialClearcoat.mul(max(max(dirt, seam.mul(0.62)), vents).oneMinus());
  mat.clearcoatRoughnessNode = clamp(
    materialClearcoatRoughness.add(grain.mul(HERO_PAINT.grainAmp)).add(panel.mul(0.03)).add(dirt.mul(0.3)),
    0.1,
    0.52,
  );
}

function buildCar(team: TeamSpec, shared: Shared, withBeam: boolean): CarVisual {
  const root = new THREE.Group();
  root.name = `car-${team.number}`;
  root.rotation.order = "YXZ";
  // R17: every car shares the refined lofted body, paint and trim (rivals were the old extruded slab and
  // read as toys); `withBeam` alone marks the player car's headlight pool.
  const hero = true;
  const bodyMat = new THREE.MeshPhysicalNodeMaterial({
    color: team.color,
    roughness: hero ? HERO_PAINT.roughness : 0.3,
    metalness: hero ? team.metalness * 0.88 : team.metalness,
    clearcoat: hero ? HERO_PAINT.clearcoat : 1,
    clearcoatRoughness: hero ? HERO_PAINT.clearcoatRoughness : 0.13,
    envMapIntensity: hero ? 1.08 : 1.22,
    vertexColors: hero,
  });
  // Car-space lofts (hull, roof, ducktail, valance) get the stripe/seam/grime shell paint; struts,
  // mirrors and the tail fascia have local-space vertices and keep the plain body paint.
  const shellMat = hero ? bodyMat.clone() : bodyMat;
  if (hero) applyHeroPaintNodes(shellMat, team.accent);
  const accentMat = new THREE.MeshStandardNodeMaterial({ color: team.accent, roughness: 0.38, metalness: 0.35 });
  const tailMat = new THREE.MeshStandardNodeMaterial({
    color: 0x590d0a,
    emissive: 0xff160e,
    emissiveIntensity: 0.75,
    roughness: 0.23,
    metalness: 0.1,
  });

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(SHADOW_WIDTH, SHADOW_LENGTH, 4, 6).rotateX(-Math.PI / 2),
    shared.shadow,
  );
  shadow.renderOrder = 1;
  shadow.frustumCulled = false;

  // Only the hull is clipped. The lip, roof and rear trim still use the intact shell paint.
  const hullMat = shellMat.clone();
  const { x, y, z } = positionLocal;
  const dy = y.sub(WHEEL_RADIUS);
  const outsideWell = (axle: number) => {
    const dz = z.sub(axle);
    return dy.mul(dy).add(dz.mul(dz)).greaterThanEqual(HERO_WHEEL_FIT.cutRadius ** 2);
  };
  const keep = abs(x).lessThanEqual(HERO_WHEEL_FIT.backX - 0.01).or(outsideWell(FRONT_Z).and(outsideWell(REAR_Z)));
  hullMat.maskNode = keep;
  hullMat.maskShadowNode = keep;
  const hull = new THREE.Mesh(hero ? shared.heroHull : shared.hull, hullMat);
  hull.castShadow = true;
  hull.receiveShadow = true;
  const lip = new THREE.Mesh(shared.wells.lip, shellMat);
  lip.castShadow = lip.receiveShadow = true;
  const liner = new THREE.Mesh(shared.wells.liner, shared.wellLiner);
  liner.receiveShadow = true;
  root.add(hull, lip, liner);

  // Dark cockpit silhouettes under translucent tracing glass (seats, dash, wheel).
  if (hero) {
    const cockpit = new THREE.Group();
    const put = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, tilt = 0): void => {
      const part = new THREE.Mesh(geo, mat);
      part.position.set(x, y, z);
      part.rotation.x = tilt;
      part.receiveShadow = true;
      cockpit.add(part);
    };
    put(shared.dashGeo, shared.cockpit, ...HERO_COCKPIT.dash.at);
    for (const side of [-1, 1] as const) {
      put(shared.seatBackGeo, shared.seat, side * HERO_COCKPIT.seatBack.at[0], HERO_COCKPIT.seatBack.at[1], HERO_COCKPIT.seatBack.at[2], HERO_COCKPIT.seatBack.tilt);
      put(shared.seatBaseGeo, shared.seat, side * HERO_COCKPIT.seatBase.at[0], HERO_COCKPIT.seatBase.at[1], HERO_COCKPIT.seatBase.at[2]);
      put(shared.headrestGeo, shared.seat, side * HERO_COCKPIT.headrest.at[0], HERO_COCKPIT.headrest.at[1], HERO_COCKPIT.headrest.at[2], HERO_COCKPIT.headrest.tilt);
    }
    put(shared.benchGeo, shared.seat, ...HERO_COCKPIT.bench.at, HERO_COCKPIT.bench.tilt);
    put(shared.steeringGeo, shared.cockpit, ...HERO_COCKPIT.steering.at, HERO_COCKPIT.steering.tilt);
    root.add(cockpit);
  }
  const glass = new THREE.Mesh(hero ? shared.heroCabin : shared.cabin, hero ? shared.heroGlass : shared.glass);
  root.add(glass);
  if (hero) {
    // Dusk sky reflection glued a few millimetres outside the raked rear glass.
    const reflection = new THREE.Mesh(shared.heroReflection, shared.heroGlassReflection);
    reflection.renderOrder = 2;
    // Body-colour quarter sail panels thicken the C-pillars and taper the side glass.
    const qr = new THREE.Mesh(shared.heroQuarterR, bodyMat);
    const ql = new THREE.Mesh(shared.heroQuarterL, bodyMat);
    qr.castShadow = ql.castShadow = true;
    qr.receiveShadow = ql.receiveShadow = true;
    root.add(reflection, qr, ql);
  }
  const roof = new THREE.Mesh(hero ? shared.heroRoof : shared.roof, shellMat);
  // heroRoofGeometry() is built in car space already; only the shared box roof needs placing.
  if (!hero) roof.position.set(0, 1.39, -0.27);
  roof.castShadow = true;
  root.add(roof);

  // R28/R29 modern greenhouse: slim flat pillars flush with the glass edges, no roof-rail bars.
  const pillarTopY = HERO_CABIN.yT + 0.012;
  for (const side of [-1, 1] as const) {
    const aBase = new THREE.Vector3(side * (HERO_CABIN.xB + 0.002), HERO_CABIN.yB, HERO_CABIN.zBF);
    const aTop = new THREE.Vector3(side * (HERO_CABIN.xT + 0.002), pillarTopY, HERO_CABIN.zTF);
    root.add(panelBetween(aBase, aTop, 0.052, 0.024, bodyMat));
    const cBase = new THREE.Vector3(side * (HERO_CABIN.xB + 0.002), HERO_CABIN.yB, HERO_CABIN.zBR);
    const cTop = new THREE.Vector3(side * (HERO_CABIN.xT + 0.002), pillarTopY, HERO_CABIN.zTR);
    root.add(panelBetween(cBase, cTop, 0.06, 0.026, bodyMat));
    const bBase = new THREE.Vector3(side * (HERO_CABIN.xB + 0.006), HERO_CABIN.yB, -0.35);
    const bTop = new THREE.Vector3(side * (HERO_CABIN.xT + 0.006), pillarTopY, -0.35);
    root.add(panelBetween(bBase, bTop, 0.022, 0.014, shared.black));
  }

  // racing stripes are painted into the shell (applyHeroPaintNodes) — the old box slabs floated
  // above the crowned roof (underside y 1.425 above the roof crown at its front edge)

  // aero: splitter, side skirts, diffuser, wing
  // Lofted body: splitter fits inside the narrower nose and the skirts tuck under the rocker
  // (the old 1.76 m splitter / x 0.865 skirts stood ~10–17 cm proud of the lofted body).
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(hero ? 1.36 : 1.76, 0.05, hero ? 0.34 : 0.46), shared.black);
  splitter.position.set(0, 0.29, hero ? 1.98 : 2.04);
  splitter.castShadow = true;
  root.add(splitter);
  for (const side of [-1, 1] as const) {
    // Stop short of the arch mouths at rocker height.
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.15, 1.74), shared.black);
    skirt.position.set(side * (hero ? 0.735 : 0.865), 0.36, hero ? -0.04 : 0.0);
    root.add(skirt);
  }
  // Hero: painted lower valance wrapping into the tail panel, with a narrower recessed dark insert.
  // Rivals keep the black diffuser slab.
  const diffuser = new THREE.Mesh(
    hero ? shared.heroValance : new RoundedBoxGeometry(1.60, 0.126, 0.37, 2, 0.035),
    hero ? shellMat : shared.black,
  );
  if (!hero) {
    diffuser.position.set(0, 0.354, -2.015);
    diffuser.rotation.x = 0.13;
  }
  diffuser.castShadow = true;
  root.add(diffuser);
  if (hero) {
    // Dark undertray tucked up and forward behind the valance lip: reads as shadow under the bumper,
    // not a plate hanging below it. No exposed diffuser vanes on the hero.
    const insert = new THREE.Mesh(new RoundedBoxGeometry(1.3, 0.06, 0.3, 2, 0.025), shared.black);
    insert.position.set(0, 0.40, -1.97);
    insert.rotation.x = 0.17;
    root.add(insert);
  } else {
    const vaneGeo = new THREE.BoxGeometry(0.027, 0.12, 0.28);
    for (const x of [-0.53, 0, 0.53]) {
      const vane = new THREE.Mesh(vaneGeo, shared.fascia);
      vane.position.set(x, 0.303, -2.075);
      vane.rotation.x = diffuser.rotation.x;
      root.add(vane);
    }
  }
  if (hero) {
    // Hero: integrated ducktail grown out of the trunk lid (car-space geometry, no posts or endplates).
    const ducktail = new THREE.Mesh(shared.heroDucktail, shellMat);
    ducktail.castShadow = true;
    ducktail.receiveShadow = true;
    root.add(ducktail);
  } else {
    for (const side of [-1, 1] as const) {
      const wingPost = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.36, 0.17), shared.black);
      wingPost.position.set(side * 0.54, 1.08, -1.95);
      root.add(wingPost);
      const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.2, 0.44), accentMat);
      endplate.position.set(side * 0.85, 1.27, -1.99);
      root.add(endplate);
    }
    const wing = new THREE.Mesh(shared.wing, bodyMat);
    wing.position.set(0, 1.275, -1.99);
    wing.rotation.x = -0.09;
    wing.castShadow = true;
    root.add(wing);
  }

  // R26 GT-style front: wide black grille in a dark surround plus paired corner intakes.
  const grilleSurround = new THREE.Mesh(shared.grilleSurroundGeo, shared.darkMetal);
  grilleSurround.position.set(0, 0.535, 2.12);
  root.add(grilleSurround);
  const grille = new THREE.Mesh(shared.grilleGeo, shared.black);
  grille.position.set(0, 0.535, 2.145);
  root.add(grille);
  // Hero tail panel is painted body colour so the lamps sit in bodywork; rivals keep the trim band.
  const fascia = new THREE.Mesh(new RoundedBoxGeometry(1.49, 0.175, 0.10, 2, 0.044), hero ? bodyMat : shared.fascia);
  fascia.position.set(0, 0.738, -2.123);
  root.add(fascia);
  for (const side of [-1, 1] as const) {
    if (hero) {
      // Aero door mirror: ellipsoid pod on a short body-colour stalk, dark elliptical glass on its back.
      const stalkFoot = heroDeckY(0.76, 0.5) - 0.01;
      root.add(strut(new THREE.Vector3(side * 0.74, stalkFoot, 0.5), new THREE.Vector3(side * 0.82, 0.982, 0.475), 0.016, bodyMat));
      const mirror = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12).scale(0.07, 0.04, 0.062), bodyMat);
      mirror.position.set(side * 0.86, 0.99, 0.47);
      mirror.rotation.y = side * 0.12; // toe the pod in slightly, like a real wind-tunnel mirror
      mirror.castShadow = true;
      root.add(mirror);
      const mirrorGlass = new THREE.Mesh(new THREE.CircleGeometry(1, 24).rotateY(Math.PI).scale(0.056, 0.03, 1), shared.mirrorGlass);
      mirrorGlass.position.set(side * 0.862, 0.99, 0.405);
      mirrorGlass.rotation.y = side * 0.12;
      root.add(mirrorGlass);
    } else {
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.095, 0.16), bodyMat);
      mirror.position.set(side * 0.99, 0.99, 0.47);
      root.add(mirror);
      const mirrorFace = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.065, 0.13), shared.accentChrome);
      mirrorFace.position.set(side * 1.095, 0.99, 0.465);
      root.add(mirrorFace);
    }

    const intake = new THREE.Mesh(shared.intakeGeo, shared.black);
    intake.position.set(side * 0.59, 0.49, 2.1);
    intake.rotation.y = side * 0.32;
    root.add(intake);
    // Swept slim headlamp hugging the hood/fender crown: dark housing and bright lens, angled back/out.
    const hlY = heroDeckY(side * 0.5, 2.08);
    const housing = new THREE.Mesh(shared.headlightHousingGeo, shared.black);
    housing.position.set(side * 0.5, hlY + 0.006, 2.08);
    housing.rotation.y = side * 0.26;
    housing.rotation.z = side * 0.1;
    root.add(housing);
    const lamp = new THREE.Mesh(shared.headlightLensGeo, shared.headlight);
    lamp.position.set(side * 0.5, hlY + 0.03, 2.084);
    lamp.rotation.y = side * 0.26;
    lamp.rotation.z = side * 0.1;
    root.add(lamp);

    // R26: four round tail lamps (two per side) — dark back, bright ring and core.
    for (const ox of [0.36, 0.55] as const) {
      const lx = side * ox;
      const back = new THREE.Mesh(shared.tailBackGeo, shared.black);
      back.position.set(lx, 0.755, -2.176);
      root.add(back);
      const ring = new THREE.Mesh(shared.tailRingGeo, tailMat);
      ring.position.set(lx, 0.755, -2.185);
      root.add(ring);
      const core = new THREE.Mesh(shared.tailCoreGeo, tailMat);
      core.position.set(lx, 0.755, -2.186);
      root.add(core);
    }
    if (hero) {
      // Recessed quad tailpipes (two per side) tucked into the valance, not bright chrome stubs.
      for (const ox of [0.3, 0.42] as const) {
        const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.11, 12, 1, true).rotateX(Math.PI / 2), shared.darkMetal);
        pipe.position.set(side * ox, 0.36, -2.09);
        root.add(pipe);
        const bore = new THREE.Mesh(new THREE.CircleGeometry(0.032, 12).rotateY(Math.PI), shared.black);
        bore.position.set(side * ox, 0.36, -2.146);
        root.add(bore);
      }
    } else {
      const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.2, 10).rotateX(Math.PI / 2), shared.accentChrome);
      exhaust.position.set(side * 0.33, 0.32, -2.13);
      root.add(exhaust);
    }
  }
  // door roundels
  const numberMat = new THREE.MeshBasicNodeMaterial({
    map: makeNumberTexture(team.number, team.numberBg, team.numberFg),
    transparent: true,
    depthWrite: false,
    toneMapped: true,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  for (const side of [-1, 1] as const) {
    // Wrap the curved door just clear of the paint.
    root.add(new THREE.Mesh(side > 0 ? shared.roundelR : shared.roundelL, numberMat));
  }

  // wheel arch lips and wheels
  const steerPivots: THREE.Object3D[] = [];
  const spins: THREE.Object3D[] = [];
  for (const side of [-1, 1] as const) {
    for (const axleZ of [FRONT_Z, REAR_Z]) {
      const { pivot, spin } = makeWheel(side, shared);
      const trackX = axleZ === FRONT_Z ? HERO_WHEEL_FIT.frontX : HERO_WHEEL_FIT.rearX;
      pivot.position.set(side * trackX, WHEEL_RADIUS, axleZ);
      root.add(pivot);
      spins.push(spin);
      if (axleZ === FRONT_Z) steerPivots.push(pivot);
    }
  }

  if (withBeam) {
    const pool = new THREE.Mesh(
      new THREE.PlaneGeometry(4.6, 8.2).rotateX(-Math.PI / 2),
      new THREE.MeshBasicNodeMaterial({
        map: shared.poolTex,
        transparent: true,
        opacity: 0.5,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
      }),
    );
    pool.position.set(0, 0.055, 4.3);
    pool.renderOrder = 2;
    root.add(pool);
  }

  return { root, shadow, steerPivots, spins, tailMat, wheelAngle: 0, steerAngle: 0 };
}

export function buildCars(scene: THREE.Scene, count: number): CarVisual[] {
  const shared = makeShared();
  const cars: CarVisual[] = [];
  for (let i = 0; i < count; i++) {
    const car = buildCar(TEAMS[i % TEAMS.length], shared, i === 0);
    scene.add(car.root, car.shadow);
    cars.push(car);
  }
  return cars;
}

function crownAt(lat: number, halfWidth: number): number {
  return 0.035 + 0.04 * Math.max(0, 1 - Math.abs(lat) / halfWidth);
}

function syncShadow(car: CarVisual, sample: TrackSample, ahead: TrackSample, behind: TrackSample, lat: number): void {
  const { shadow, root } = car;
  const yaw = root.rotation.y;
  shadow.position.set(root.position.x, sample.y, root.position.z);
  shadow.rotation.y = yaw;
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const crossX = c * sample.nx - s * sample.nz;
  const crossZ = s * sample.nx + c * sample.nz;
  const alongX = c * sample.tx - s * sample.tz;
  const alongZ = s * sample.tx + c * sample.tz;
  const gradeRun = (ahead.x - behind.x) * sample.tx + (ahead.z - behind.z) * sample.tz;
  const edgeRun = (ahead.nx - behind.nx) * sample.tx + (ahead.nz - behind.nz) * sample.tz;
  const pos = shadow.geometry.getAttribute("position");
  // Match the asphalt's crown and grade, not the chassis' pitch and roll.
  // shortcut: local grade approximation; use road triangles if a sharper grade is added.
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const lateral = lat + x * crossX + z * crossZ;
    const grade = (ahead.y - behind.y) / Math.max(1, gradeRun + lateral * edgeRun);
    pos.setY(i, crownAt(lateral, sample.halfWidth) + (x * alongX + z * alongZ) * grade + 0.028);
  }
  pos.needsUpdate = true;
}

/** Sync visual transforms from a frozen RaceSnapshot. Poses/yaw/elevation come straight from the sim. */
export function syncCars(cars: CarVisual[], snapshot: RaceSnapshot, course: Course, simDt: number, snap = false): void {
  for (let i = 0; i < cars.length && i < snapshot.racers.length; i++) {
    const car = cars[i];
    const r = snapshot.racers[i];
    const sample = courseSampleAt(course, r.track.s);
    const lat = r.track.lateral;
    const crown = crownAt(lat, sample.halfWidth);
    const ahead = courseSampleAt(course, r.track.s + 1.6);
    const behind = courseSampleAt(course, r.track.s - 1.6);
    const slope = (ahead.y - behind.y) / 3.2;
    const pitch = -Math.atan(slope);
    const steer = r.steer;
    const roll = THREE.MathUtils.clamp(-r.velocity.speed * steer * 0.008, -0.055, 0.055);
    car.root.position.set(r.pose.x, r.pose.y + crown, r.pose.z);
    car.root.rotation.x = pitch;
    car.root.rotation.y = r.pose.yaw;
    car.root.rotation.z = roll;
    syncShadow(car, sample, ahead, behind, lat);
    car.wheelAngle += (r.velocity.forward * simDt) / WHEEL_RADIUS;
    if (snap) {
      car.steerAngle = steer;
    } else {
      car.steerAngle += (steer - car.steerAngle) * Math.min(1, simDt * 18);
    }
    for (const pivot of car.steerPivots) pivot.rotation.y = car.steerAngle;
    for (const spin of car.spins) spin.rotation.x = car.wheelAngle;
    const braking = r.inputs.brake > 0.1 || r.inputs.handbrake || r.race.finished;
    car.tailMat.emissiveIntensity = braking ? 3.0 : 0.75;
  }
}
