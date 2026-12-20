// Harbor circuit visuals. Every road, marking, barrier, puddle, grid slot and Slingshot gate is
// sampled directly from HARBOR (centreline, width, elevation, rail points) so visuals match the sim.
import * as THREE from "three/webgpu";
import { uv as uvNode } from "three/tsl";
import { courseSampleAt, type Course, type TrackSample } from "../sim/course.ts";
import {
  makeAsphaltTextures,
  makeBarrierTexture,
  makeCheckerTexture,
  makeConcreteTexture,
  makeGridSlotTexture,
  makePuddleTexture,
  makeRoadChevronTexture,
  makeSignTexture,
  makeWaterGlintTexture,
  type SignSpec,
} from "./textures.ts";

export interface HarborTrack {
  group: THREE.Group;
  startLights: THREE.Mesh[];
}

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

function roadY(s: TrackSample, lat: number): number {
  return s.y + 0.035 + 0.04 * Math.max(0, 1 - Math.abs(lat) / s.halfWidth);
}

function stripGeometry(
  course: Course,
  a: (s: TrackSample) => [number, number],
  b: (s: TrackSample) => [number, number],
  material: THREE.Material,
  uvScaleV = 0.25,
): THREE.Mesh {
  const n = course.sampleCount;
  const pos = new Float32Array(n * 2 * 3);
  const uv = new Float32Array(n * 2 * 2);
  const idx: number[] = [];
  for (let i = 0; i < n; i++) {
    const s = course.samples[i];
    const [la, ya] = a(s);
    const [lb, yb] = b(s);
    const o = i * 6;
    pos[o] = s.x + s.nx * la;
    pos[o + 1] = ya;
    pos[o + 2] = s.z + s.nz * la;
    pos[o + 3] = s.x + s.nx * lb;
    pos[o + 4] = yb;
    pos[o + 5] = s.z + s.nz * lb;
    const u = i * 2 * 2;
    uv[u] = 0;
    uv[u + 1] = s.s * uvScaleV;
    uv[u + 2] = 1;
    uv[u + 3] = s.s * uvScaleV;
    const next = (i + 1) % n;
    const i0 = i * 2;
    const i1 = i * 2 + 1;
    const n0 = next * 2;
    const n1 = next * 2 + 1;
    idx.push(i0, n0, i1, n0, n1, i1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return new THREE.Mesh(g, material);
}

function roadGeometry(course: Course): THREE.BufferGeometry {
  const n = course.sampleCount;
  const pos = new Float32Array(n * 3 * 3);
  const uv = new Float32Array(n * 3 * 2);
  const idx: number[] = [];
  for (let i = 0; i < n; i++) {
    const s = course.samples[i];
    for (let c = 0; c < 3; c++) {
      const lat = (c / 2 - 0.5) * 2 * s.halfWidth;
      const o = (i * 3 + c) * 3;
      pos[o] = s.x + s.nx * lat;
      pos[o + 1] = roadY(s, lat);
      pos[o + 2] = s.z + s.nz * lat;
      const u = (i * 3 + c) * 2;
      uv[u] = c / 2;
      uv[u + 1] = s.s / 15;
    }
    const next = (i + 1) % n;
    for (let c = 0; c < 2; c++) {
      const a = i * 3 + c;
      const b = next * 3 + c;
      const d = i * 3 + c + 1;
      const e = next * 3 + c + 1;
      idx.push(a, b, d, b, e, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Dashed centre line, only emitting quads inside the dash windows. */
function dashedCentreLine(course: Course, material: THREE.Material): THREE.Mesh {
  const n = course.sampleCount;
  const pos: number[] = [];
  const idx: number[] = [];
  let v = 0;
  const addQuad = (s: TrackSample, next: TrackSample, latA: number, latB: number): void => {
    for (const [smp, lat] of [[s, latA], [s, latB], [next, latA], [next, latB]] as [TrackSample, number][]) {
      pos.push(smp.x + smp.nx * lat, roadY(smp, lat) + 0.022, smp.z + smp.nz * lat);
    }
    idx.push(v, v + 2, v + 1, v + 2, v + 3, v + 1);
    v += 4;
  };
  for (let i = 0; i < n; i++) {
    const phase = i % 18;
    if (phase >= 7) continue;
    addQuad(course.samples[i], course.samples[(i + 1) % n], -0.075, 0.075);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return new THREE.Mesh(g, material);
}

/** Barrier ribbon whose inner face sits exactly on HARBOR's rail points. */
export function barrierGeometry(course: Course, side: 1 | -1): THREE.BufferGeometry {
  const n = course.sampleCount;
  // lateral offset outside the rail, height above the road sample
  const profile: [number, number][] = [
    [0.0, -0.02],
    [0.035, 0.34],
    [0.1, 0.8],
    [0.31, 0.8],
    [0.37, -0.02],
  ];
  const P = profile.length;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const repeats = Math.round(course.length / 8);
  // Duplicate the first profile with the final UV so the last segment doesn't interpolate backwards.
  for (let i = 0; i <= n; i++) {
    const s = course.samples[i % n];
    for (let p = 0; p < P; p++) {
      const lat = side * (s.halfWidth + profile[p][0]);
      pos.push(s.x + s.nx * lat, s.y + profile[p][1], s.z + s.nz * lat);
      uv.push(p / (P - 1), i * repeats / n);
    }
    if (i === n) break;
    const next = i + 1;
    for (let p = 0; p < P - 1; p++) {
      const a = i * P + p;
      const b = next * P + p;
      const c = i * P + p + 1;
      const d = next * P + p + 1;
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

function addBarrierReflectors(parent: THREE.Group, course: Course): void {
  const step = 30;
  const count = Math.ceil(course.sampleCount / step) * 2;
  const geo = new THREE.BoxGeometry(0.075, 0.18, 0.11);
  const mat = new THREE.MeshStandardNodeMaterial({
    color: 0xffa447,
    emissive: 0xff7b1a,
    emissiveIntensity: 1.8,
    roughness: 0.42,
    metalness: 0.0,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const scale = new THREE.Vector3(1, 1, 1);
  let k = 0;
  for (let i = 0; i < course.sampleCount; i += step) {
    const s = course.samples[i];
    for (const side of [-1, 1] as const) {
      const lat = side * (s.halfWidth + 0.2);
      q.setFromAxisAngle(up, Math.atan2(s.tx, s.tz));
      m.compose(V(s.x + s.nx * lat, s.y + 0.88, s.z + s.nz * lat), q, scale);
      mesh.setMatrixAt(k++, m);
    }
  }
  mesh.count = k;
  mesh.instanceMatrix.needsUpdate = true;
  parent.add(mesh);
}

interface GantryOptions {
  height: number;
  sideClear: number;
  sign: SignSpec;
  signCap?: number;
  startLights?: number;
}

function addGantry(parent: THREE.Group, course: Course, sAt: number, opts: GantryOptions): { lights: THREE.Mesh[] } {
  const sample = courseSampleAt(course, sAt);
  const g = new THREE.Group();
  g.position.set(sample.x, sample.y, sample.z);
  const yaw = Math.atan2(sample.tx, sample.tz);
  g.rotation.y = yaw;
  const span = sample.halfWidth + opts.sideClear;
  const H = opts.height;
  const steel = new THREE.MeshStandardNodeMaterial({ color: 0x28313b, roughness: 0.48, metalness: 0.7 });
  const trim = new THREE.MeshStandardNodeMaterial({ color: 0xd8a23e, roughness: 0.52, metalness: 0.32, emissive: 0x3a2106, emissiveIntensity: 0.25 });
  const postGeo = new THREE.BoxGeometry(0.3, H, 0.3);
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(postGeo, steel);
    post.position.set(side * span, H / 2, 0);
    post.castShadow = true;
    g.add(post);
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.3, 0.72), steel);
    base.position.set(side * span, 0.15, 0);
    g.add(base);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(span * 2 + 0.55, 0.28, 0.36), steel);
  beam.position.set(0, H, 0);
  beam.castShadow = true;
  g.add(beam);
  const lowerChord = new THREE.Mesh(new THREE.BoxGeometry(span * 2, 0.1, 0.12), trim);
  lowerChord.position.set(0, H - 0.36, 0);
  g.add(lowerChord);
  // lattice diagonals give the gantry a fabricated port-truss read
  const diagCount = Math.max(4, Math.round(span));
  const chordLen = (span * 2) / diagCount;
  for (let i = 0; i < diagCount; i++) {
    const diag = new THREE.Mesh(new THREE.BoxGeometry(0.055, chordLen * 0.48, 0.06), steel);
    const cx = -span + chordLen * (i + 0.5);
    diag.position.set(cx, H - 0.18, 0);
    diag.rotation.z = (i % 2 === 0 ? 1 : -1) * Math.atan2(0.34, chordLen);
    g.add(diag);
  }

  const tex = makeSignTexture(opts.sign);
  const signW = Math.min(span * 1.72, opts.signCap ?? 10.2);
  const signH = signW / 4;
  const signMat = new THREE.MeshBasicNodeMaterial({ map: tex, toneMapped: false, fog: true });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(signW, signH), signMat);
  sign.position.set(0, H - 0.52 - signH / 2, -0.24);
  sign.rotation.y = Math.PI;
  g.add(sign);
  const back = new THREE.Mesh(new THREE.BoxGeometry(signW + 0.16, signH + 0.16, 0.08), steel);
  back.position.set(0, sign.position.y, -0.17);
  g.add(back);
  // catwalk under the sign for silhouette depth
  const catwalk = new THREE.Mesh(new THREE.BoxGeometry(signW + 0.4, 0.07, 0.58), steel);
  catwalk.position.set(0, sign.position.y - signH / 2 - 0.16, -0.38);
  g.add(catwalk);

  const lights: THREE.Mesh[] = [];
  if (opts.startLights) {
    const lensGeo = new THREE.CircleGeometry(0.15, 16);
    for (let i = 0; i < opts.startLights; i++) {
      const mat = new THREE.MeshBasicNodeMaterial({ color: i === 0 ? 0xff3b2e : 0x3a1410, toneMapped: false });
      const lens = new THREE.Mesh(lensGeo, mat);
      const x = (i - (opts.startLights - 1) / 2) * 0.55;
      // housing face is at z −0.30 (centre −0.24, depth 0.12): sit the lens 6 mm proud to avoid z-fighting
      lens.position.set(x, H - 0.72 - signH - 0.25, -0.306);
      lens.rotation.y = Math.PI;
      g.add(lens);
      const housing = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.12), steel);
      housing.position.set(x, lens.position.y, -0.24);
      g.add(housing);
      lights.push(lens);
    }
  }
  parent.add(g);
  return { lights };
}

function addPuddles(parent: THREE.Group, course: Course, seed: number): void {
  const spots: [number, [number, number]][] = [
    [24, [0.8, 4.8]], [47, [-2.2, 5.5]], [72, [1.9, 3.8]], [96, [-0.8, 4.5]],
    [150, [-3.4, 5.8]], [178, [2.6, 6.2]], [204, [-1.8, 4.2]], [258, [2.2, 5.2]],
    [332, [-1.2, 4.4]], [362, [1.4, 4.8]], [458, [-1.8, 5.4]], [492, [1.7, 4.6]],
    [526, [-1.5, 5.8]], [588, [1.6, 5.2]], [650, [-2.4, 4.8]], [690, [1.6, 4.4]],
  ];
  const mat = new THREE.MeshPhysicalNodeMaterial({
    map: makePuddleTexture(),
    roughness: 0.13,
    metalness: 0.04,
    clearcoat: 0.35,
    clearcoatRoughness: 0.08,
    envMapIntensity: 0.82,
    transparent: true,
    opacity: 0.7,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const geo = new THREE.PlaneGeometry(3.4, 1);
  geo.rotateX(-Math.PI / 2);
  let k = 0;
  for (const [sAt, [lat, len]] of spots) {
    const s = courseSampleAt(course, sAt);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(s.x + s.nx * lat, roadY(s, lat) + 0.012, s.z + s.nz * lat);
    mesh.rotation.y = Math.atan2(s.tx, s.tz) + ((seed + k) % 3 - 1) * 0.08;
    mesh.scale.set(0.85 + ((k * 7) % 5) * 0.13, 1, len);
    mesh.renderOrder = 2;
    parent.add(mesh);
    k++;
  }
}

/** R24: narrow warm glints on the bend apex so wet patches pick up the dock lamps. */
function addRoadGlints(parent: THREE.Group, course: Course): void {
  const mat = new THREE.MeshBasicNodeMaterial({
    map: makeWaterGlintTexture(),
    transparent: true,
    opacity: 0.38,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: true,
  });
  const geo = new THREE.PlaneGeometry(0.72, 1);
  geo.rotateX(-Math.PI / 2);
  const spots: [number, number, number][] = [
    [162, -1.6, 1.9], [167, 0.8, 1.6], [181, 1.9, 2.3], [185, -0.7, 1.5],
  ];
  for (const [sAt, lat, len] of spots) {
    const s = courseSampleAt(course, sAt);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(s.x + s.nx * lat, roadY(s, lat) + 0.018, s.z + s.nz * lat);
    mesh.rotation.y = Math.atan2(s.tx, s.tz);
    mesh.scale.set(1, 1, len);
    mesh.renderOrder = 3;
    parent.add(mesh);
  }
}

export function buildTrack(course: Course): HarborTrack {
  const group = new THREE.Group();
  group.name = "harbor-track";
  const asphalt = makeAsphaltTextures();
  const concrete = makeConcreteTexture();
  concrete.repeat.set(2, 2);

  const roadMat = new THREE.MeshStandardNodeMaterial({
    map: asphalt.map,
    roughnessMap: asphalt.roughnessMap,
    roughness: 0.9,
    metalness: 0.05,
    color: 0xffffff,
    envMapIntensity: 0.85,
  });
  const road = new THREE.Mesh(roadGeometry(course), roadMat);
  road.receiveShadow = true;
  road.name = "harbor-road";
  group.add(road);

  // wet shoulders and sloped embankments align with the sampled elevation (includes the hill)
  const shoulderMat = new THREE.MeshStandardNodeMaterial({ map: concrete, color: 0xaaa69e, roughness: 0.82, metalness: 0.02, side: THREE.DoubleSide });
  const earthMat = new THREE.MeshStandardNodeMaterial({ color: 0x3c403d, roughness: 0.96, metalness: 0.0, side: THREE.DoubleSide });
  for (const side of [-1, 1] as const) {
    const shoulder = stripGeometry(
      course,
      (s) => [side * (s.halfWidth + 2.45), s.y - 0.06],
      (s) => [side * (s.halfWidth + 0.35), roadY(s, side * s.halfWidth) - 0.035],
      shoulderMat,
      0.2,
    );
    shoulder.receiveShadow = true;
    group.add(shoulder);
    const bank = stripGeometry(
      course,
      (s) => [side * (s.halfWidth + 8.2), -0.13],
      (s) => [side * (s.halfWidth + 2.45), s.y - 0.06],
      earthMat,
      0.08,
    );
    bank.receiveShadow = true;
    group.add(bank);
  }

  // rails: barrier inner faces on HARBOR's left/right rail points, following sample elevation
  const barrierMat = new THREE.MeshStandardNodeMaterial({ map: makeBarrierTexture(), roughness: 0.78, metalness: 0.02, side: THREE.DoubleSide });
  for (const side of [-1, 1] as const) {
    const barrier = new THREE.Mesh(barrierGeometry(course, side), barrierMat);
    barrier.castShadow = true;
    barrier.receiveShadow = true;
    group.add(barrier);
  }
  addBarrierReflectors(group, course);

  // Contact occlusion where the barrier meets the road: a soft dark falloff from ~0.85 m out to the
  // barrier foot (u = 0 inner → 1 at the barrier), drawn just above the asphalt and below the edge line.
  const barrierAoMat = new THREE.MeshBasicNodeMaterial({
    color: 0x000000,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: true,
  });
  barrierAoMat.opacityNode = uvNode().x.pow(2.2).mul(0.5);
  for (const side of [-1, 1] as const) {
    const ao = stripGeometry(
      course,
      (s) => {
        const lat = side * (s.halfWidth - 0.85);
        return [lat, roadY(s, lat) + 0.008];
      },
      (s) => [side * s.halfWidth, roadY(s, side * s.halfWidth) + 0.008],
      barrierAoMat,
    );
    ao.renderOrder = 1;
    ao.name = `barrier-contact-ao-${side > 0 ? "r" : "l"}`;
    group.add(ao);
  }

  // road markings
  const paintMat = new THREE.MeshStandardNodeMaterial({ color: 0xe7e0cf, roughness: 0.52, metalness: 0.0, emissive: 0x29251d, emissiveIntensity: 0.25 });
  for (const side of [-1, 1] as const) {
    const line = stripGeometry(
      course,
      (s) => {
        const lat = side * (s.halfWidth - 0.46) - 0.075;
        return [lat, roadY(s, lat) + 0.021];
      },
      (s) => {
        const lat = side * (s.halfWidth - 0.46) + 0.075;
        return [lat, roadY(s, lat) + 0.021];
      },
      paintMat,
      0.5,
    );
    line.receiveShadow = true;
    group.add(line);
  }
  group.add(dashedCentreLine(course, paintMat));

  // start/finish checker band across the full dock width
  const startSample = courseSampleAt(course, 0);
  const bandW = startSample.halfWidth * 2 - 0.5;
  const checkerGeo = new THREE.PlaneGeometry(bandW, 1.7);
  checkerGeo.rotateX(-Math.PI / 2);
  const checker = new THREE.Mesh(
    checkerGeo,
    new THREE.MeshStandardNodeMaterial({ map: makeCheckerTexture(20, 2), roughness: 0.62, metalness: 0.0 }),
  );
  checker.position.set(startSample.x, roadY(startSample, 0) + 0.025, startSample.z);
  checker.rotation.y = Math.atan2(startSample.tx, startSample.tz);
  checker.receiveShadow = true;
  group.add(checker);

  // grid slot markings sampled from HARBOR.grid
  const slotGeo = new THREE.PlaneGeometry(2.5, 2.8);
  slotGeo.rotateZ(Math.PI);
  slotGeo.rotateX(-Math.PI / 2);
  const slotMat = new THREE.MeshBasicNodeMaterial({ map: makeGridSlotTexture(), transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2 });
  for (const slot of course.grid) {
    const s = courseSampleAt(course, slot.s);
    const mesh = new THREE.Mesh(slotGeo, slotMat);
    const lat = slot.lateral;
    mesh.position.set(s.x + s.nx * lat, roadY(s, lat) + 0.028, s.z + s.nz * lat);
    mesh.rotation.y = Math.atan2(s.tx, s.tz);
    group.add(mesh);
  }

  addPuddles(group, course, 5);
  addRoadGlints(group, course);

  // start/finish gantry (readable from the grid)
  const startGantry = addGantry(group, course, 0, {
    height: 8.0,
    sideClear: 1.35,
    signCap: 10.6,
    startLights: 4,
    sign: {
      kicker: "HARBOR CIRCUIT  ·  ONE LAP  ·  FOUR CARS",
      title: "START  /  FINISH",
      subtitle: "BREAKWATER  ·  DOCK STRAIGHT",
      bg: "#0b1827",
      fg: "#f3eee2",
      accent: "#ffb14d",
      checker: true,
    },
  });

  // Slingshot zone 0 (drift bend): first gates mark the route in and out
  const zone = course.zones[0];
  const entryS = zone ? zone.startS : 118;
  const exitS = zone ? zone.endS : 220;
  addGantry(group, course, entryS, {
    height: 7.2,
    sideClear: 1.0,
    signCap: 10.0,
    sign: {
      kicker: "SLINGSHOT ZONE 01  ·  ENTRY",
      title: "DRIFT BEND",
      subtitle: "HOLD THE SLIDE  ·  STRAIGHTEN AT EXIT",
      bg: "#261405",
      fg: "#ffe9c5",
      accent: "#ff9f3f",
      arrow: -1,
    },
  });
  addGantry(group, course, exitS, {
    height: 7.2,
    sideClear: 1.0,
    signCap: 10.0,
    sign: {
      kicker: "SLINGSHOT ZONE 01  ·  OUT",
      title: "SLINGSHOT EXIT",
      subtitle: "STRAIGHTEN TO RELEASE BOOST",
      bg: "#071f25",
      fg: "#eaf6f1",
      accent: "#59d8c2",
      arrow: -1,
    },
  });

  // painted chevrons through the bend show the leftward route of travel
  const chevronMat = new THREE.MeshBasicNodeMaterial({
    map: makeRoadChevronTexture(),
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    opacity: 0.9,
    polygonOffset: true,
    polygonOffsetFactor: -3,
  });
  const chevronGeo = new THREE.PlaneGeometry(4.2, 9.5);
  chevronGeo.rotateX(-Math.PI / 2);
  for (const sAt of [entryS + 8, entryS + 30, entryS + 54, entryS + 78]) {
    const s = courseSampleAt(course, sAt);
    const mesh = new THREE.Mesh(chevronGeo, chevronMat);
    const lat = s.curvature * 70;
    mesh.position.set(s.x + s.nx * lat, roadY(s, lat) + 0.03, s.z + s.nz * lat);
    mesh.rotation.y = Math.atan2(s.tx, s.tz);
    mesh.renderOrder = 3;
    group.add(mesh);
  }

  return { group, startLights: startGantry.lights };
}
