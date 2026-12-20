// Dusk freight-port set dressing: quay, harbor water, ship-to-shore cranes, freighter,
// container yard, warehouses, tanks, lighthouse and distance silhouettes. All procedural.
import * as THREE from "three/webgpu";
import { cameraPosition, equirectUV, positionWorld, texture } from "three/tsl";
import { HARBOR, courseSampleAt, type Course, type TrackSample } from "../sim/course.ts";
import {
  makeConcreteTexture,
  makeContainerTexture,
  makeGlowTexture,
  makeLightPoolTexture,
  makeSkyTexture,
  makeWaterGlintTexture,
  makeWaterNormalTexture,
  makeWarehouseSignTexture,
} from "./textures.ts";

export interface Atmosphere {
  sun: THREE.DirectionalLight;
  envTarget: THREE.CubeRenderTarget;
}

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

// Shared unit primitives + a small instancing batch for new quayside props (one draw per material).
const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const UNIT_WHEEL = new THREE.CylinderGeometry(1, 1, 1, 12).rotateZ(Math.PI / 2);
const UNIT_PIPE = new THREE.CylinderGeometry(1, 1, 1, 10).rotateZ(Math.PI / 2);

interface Stamp {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  rot: number;
  color: number;
}

class StampBatch {
  readonly stamps: Stamp[] = [];

  add(x: number, y: number, z: number, sx: number, sy: number, sz: number, rot = 0, color = 0xffffff): void {
    this.stamps.push({ x, y, z, sx, sy, sz, rot, color });
  }

  build(
    parent: THREE.Object3D,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    opts: { cast?: boolean; receive?: boolean; color?: boolean } = {},
  ): void {
    if (this.stamps.length === 0) return;
    const mesh = new THREE.InstancedMesh(geometry, material, this.stamps.length);
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const up = V(0, 1, 0);
    const c = new THREE.Color();
    for (let i = 0; i < this.stamps.length; i++) {
      const st = this.stamps[i];
      p.set(st.x, st.y, st.z);
      q.setFromAxisAngle(up, st.rot);
      s.set(st.sx, st.sy, st.sz);
      m.compose(p, q, s);
      mesh.setMatrixAt(i, m);
      if (opts.color) mesh.setColorAt(i, c.setHex(st.color));
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (opts.color && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = opts.cast ?? true;
    mesh.receiveShadow = opts.receive ?? true;
    parent.add(mesh);
  }
}

/** Linear blend of two 0xRRGGBB colours (t = 0 → a, 1 → b). */
function mixHex(a: number, b: number, t: number): number {
  const ch = (s: number): number => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

function shadeHex(hex: number, mul: number): number {
  const r = Math.min(255, Math.round(((hex >> 16) & 255) * mul));
  const g = Math.min(255, Math.round(((hex >> 8) & 255) * mul));
  const b = Math.min(255, Math.round((hex & 255) * mul));
  return (r << 16) | (g << 8) | b;
}

/** Deterministic per-container sun fade, dusty tint and shade so stacks don't repeat identical paint. */
function weatherContainerColor(hex: number, rand: () => number): number {
  const fade = rand() * 0.32;
  const shade = 0.77 + rand() * 0.25;
  const r = Math.round((((hex >> 16) & 255) * (1 - fade) + 137 * fade) * shade);
  const g = Math.round((((hex >> 8) & 255) * (1 - fade) + 123 * fade) * shade);
  const b = Math.round(((hex & 255) * (1 - fade) + 108 * fade) * shade);
  return (Math.min(255, r) << 16) | (Math.min(255, g) << 8) | Math.min(255, b);
}

export function containerGeometry(w: number, h: number, l: number): THREE.BoxGeometry {
  const g = new THREE.BoxGeometry(w, h, l);
  const uv = g.getAttribute("uv"), normal = g.getAttribute("normal");
  for (let i = 0; i < uv.count; i++) {
    const end = Math.abs(normal.getZ(i)) > 0.5;
    const x = (end ? 1024 : 0) + 4 + uv.getX(i) * (end ? 504 : 1016);
    uv.setXY(i, x / 1536, (4 + uv.getY(i) * 504) / 512);
  }
  return g;
}

/** Raised edge rails and corner posts; smaller ribs are baked into the steel. */
function addContainerDetails(
  batch: StampBatch,
  item: { x: number; y: number; z: number; rot?: number; color: number },
  w: number,
  h: number,
  l: number,
): void {
  const rot = item.rot ?? 0;
  const cs = Math.cos(rot);
  const sn = Math.sin(rot);
  const detailColor = shadeHex(item.color, 0.76);
  const stamp = (lx: number, ly: number, lz: number, sx: number, sy: number, sz: number): void => {
    batch.add(item.x + lx * cs + lz * sn, item.y + ly, item.z - lx * sn + lz * cs, sx, sy, sz, rot, detailColor);
  };
  const sideX = w / 2 + 0.02;
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) stamp(sx * sideX, sy * (h / 2 - 0.1), 0, 0.08, 0.09, l - 0.1);
  }
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      stamp(sx * (w / 2 - 0.045), 0, sz * (l / 2 - 0.045), 0.15, h - 0.02, 0.15);
    }
  }
}

function strut(a: THREE.Vector3, b: THREE.Vector3, radius: number, mat: THREE.Material, sides = 6): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, sides), mat);
  mesh.position.copy(a).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(V(0, 1, 0), dir.normalize());
  return mesh;
}

export function setupAtmosphere(renderer: THREE.WebGPURenderer, scene: THREE.Scene): Atmosphere {
  const sun = new THREE.DirectionalLight(0xffbf8a, 3.35);
  sun.position.set(-95, 62, -35);
  sun.target.position.set(64, 0, 72);

  // One direction-based panorama drives both the PMREM environment and the visible dome, so the painted
  // sun, its glow and the cloud lighting line up with the DirectionalLight azimuth.
  const skyTex = makeSkyTexture(sun.position.clone().sub(sun.target.position));
  skyTex.mapping = THREE.EquirectangularReflectionMapping;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTarget = pmrem.fromEquirectangular(skyTex);
  pmrem.dispose();
  scene.environment = envTarget.texture;
  scene.environmentIntensity = 0.72;

  scene.fog = new THREE.FogExp2(0x9a8189, 0.0025);

  const domeMaterial = new THREE.MeshBasicNodeMaterial({
    side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false,
  });
  // Match PMREM longitude, without sphere-UV mirroring or camera-translation parallax.
  const skyRay = positionWorld.sub(cameraPosition).normalize();
  domeMaterial.colorNode = texture(skyTex, equirectUV(skyRay), 0);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(760, 48, 24), domeMaterial);
  dome.name = "dusk-sky-dome";
  dome.renderOrder = -10;
  dome.frustumCulled = false;
  scene.add(dome);

  const hemi = new THREE.HemisphereLight(0x9ab4e8, 0x48372f, 1.15);
  scene.add(hemi);

  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -130;
  sun.shadow.camera.right = 130;
  sun.shadow.camera.top = 140;
  sun.shadow.camera.bottom = -110;
  sun.shadow.camera.near = 10;
  sun.shadow.camera.far = 360;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.045;
  sun.shadow.camera.updateProjectionMatrix();
  scene.add(sun, sun.target);

  // R23: tame the cool fill slightly; with the rougher wet asphalt this cuts the blue road hotspot.
  const coolRim = new THREE.DirectionalLight(0x92a0c4, 0.55);
  coolRim.position.set(120, 55, 210);
  coolRim.target.position.set(60, 0, 60);
  scene.add(coolRim, coolRim.target);

  return { sun, envTarget };
}

function addBox(parent: THREE.Object3D, w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material, cast = true): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = cast;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function buildCrane(
  parent: THREE.Group,
  x: number,
  z: number,
  boomLen: number,
  phase: number,
  mats: { orange: THREE.Material; steel: THREE.Material; white: THREE.Material; dark: THREE.Material; red: THREE.Material; warm: THREE.Material },
): void {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const legH = 23.4;
  const legX = 1.95;
  const legZ = 4.6;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addBox(g, 0.72, legH, 0.72, sx * legX, legH / 2, sz * legZ, mats.orange);
      addBox(g, 1.15, 0.45, 1.15, sx * legX, 0.22, sz * legZ, mats.dark);
    }
    // portal braces on each side frame
    for (const y of [8.4, 17.2]) {
      addBox(g, 0.42, 0.42, legZ * 2, sx * legX, y, 0, mats.orange);
    }
    g.add(strut(V(sx * legX, 2.2, -legZ), V(sx * legX, 8.2, legZ), 0.12, mats.orange));
    g.add(strut(V(sx * legX, 8.6, legZ), V(sx * legX, 16.9, -legZ), 0.12, mats.orange));
    g.add(strut(V(sx * legX, 17.5, -legZ), V(sx * legX, 23.0, legZ), 0.11, mats.orange));
  }
  for (const sz of [-1, 1]) {
    addBox(g, legX * 2, 0.5, 0.5, 0, 12.0, sz * legZ, mats.orange);
    addBox(g, legX * 2, 0.55, 0.55, 0, legH - 0.5, sz * legZ, mats.orange);
  }
  // portal platform and machinery house
  addBox(g, 5.4, 0.8, 10.6, 0, legH + 0.25, 0, mats.steel);
  addBox(g, 4.0, 2.3, 5.4, 0.4, legH + 1.75, 1.1, mats.white);
  addBox(g, 4.06, 0.5, 5.46, 0.4, legH + 2.3, 1.1, mats.warm, false);

  // A-frame mast
  for (const sz of [-1, 1]) {
    g.add(strut(V(1.7, legH + 0.5, sz * 2.0), V(0.7, legH + 16.0, 0), 0.16, mats.orange));
  }
  const apex = V(0.7, legH + 16.0, 0);
  g.add(strut(V(1.7, legH + 10, -2.0), V(1.7, legH + 10, 2.0), 0.15, mats.orange));

  // luffing boom angled up over the harbor water
  const boom = new THREE.Group();
  boom.position.set(0.8, legH + 3.6, 0);
  boom.rotation.z = -0.13 - phase * 0.006;
  g.add(boom);
  addBox(boom, boomLen, 0.95, 1.45, -boomLen / 2 + 1.0, 0, 0, mats.orange);
  addBox(boom, boomLen * 0.86, 0.35, 0.35, -boomLen / 2 + 1.0, 1.05, 0.8, mats.orange);
  addBox(boom, boomLen * 0.86, 0.35, 0.35, -boomLen / 2 + 1.0, 1.05, -0.8, mats.orange);
  const top = boom.localToWorld(V(1.0, 0, 0));
  const endWorld = boom.localToWorld(V(-boomLen + 1.0, 1.0, 0));
  g.add(strut(V(apex.x, apex.y, 0.6), V(endWorld.x, endWorld.y, 0.6), 0.06, mats.steel));
  g.add(strut(V(apex.x, apex.y, -0.6), V(endWorld.x, endWorld.y, -0.6), 0.06, mats.steel));
  g.add(strut(V(apex.x, apex.y, 0), V(top.x, top.y + 0.8, 0), 0.07, mats.steel));

  // trolley, cab, cables and a lifted box
  const trolleyX = -boomLen * 0.52 - phase * 0.8;
  const trolleyWorld = boom.localToWorld(V(trolleyX, 0, 0));
  addBox(boom, 2.5, 0.55, 3.2, trolleyX, -0.6, 0, mats.steel);
  addBox(boom, 2.65, 2.15, 2.65, trolleyX, -2.0, 0, mats.white);
  addBox(boom, 2.7, 0.55, 2.7, trolleyX, -1.75, 0, mats.dark, false);
  for (const sz of [-0.95, 0.95]) {
    g.add(strut(V(trolleyWorld.x, trolleyWorld.y - 1.1, sz), V(trolleyWorld.x, 17.6, sz), 0.035, mats.dark, 5));
  }
  addBox(g, 2.9, 0.25, 6.4, trolleyWorld.x, 17.5, 0, mats.orange);
  addBox(g, 2.44, 2.58, 6.0, trolleyWorld.x, 16.08, 0, mats.white);

  // warning lights
  const lightGeo = new THREE.SphereGeometry(0.3, 10, 7);
  for (const [lx, ly, lz] of [[apex.x, apex.y + 0.3, 0], [endWorld.x, endWorld.y + 1.1, 0]] as [number, number, number][]) {
    const lamp = new THREE.Mesh(lightGeo, mats.red);
    lamp.position.set(lx, ly, lz);
    g.add(lamp);
  }
  parent.add(g);
}

function buildShip(parent: THREE.Group, mats: { hull: THREE.Material; red: THREE.Material; white: THREE.Material; dark: THREE.Material; warm: THREE.Material; steel: THREE.Material; cargo: THREE.Material; rails: THREE.Material }): void {
  const ship = new THREE.Group();
  ship.position.set(-31.5, 0, 51);
  parent.add(ship);
  const plan: [number, number][] = [
    [-5.2, -38], [5.2, -38], [5.2, 10], [4.8, 22], [3.4, 31], [1.6, 37], [0, 40],
    [-1.6, 37], [-3.4, 31], [-4.8, 22], [-5.2, 10],
  ];
  const hullAt = (depth: number, yBase: number, mat: THREE.Material, bevel: number): THREE.Mesh => {
    const shape = new THREE.Shape();
    shape.moveTo(plan[0][0], -plan[0][1]);
    for (let i = 1; i < plan.length; i++) shape.lineTo(plan[i][0], -plan[i][1]);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, steps: 1 });
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = yBase;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };
  ship.add(hullAt(1.85, -1.05, mats.red, 0.08));
  ship.add(hullAt(3.6, 0.75, mats.hull, 0.12));

  // deck cargo (instanced, colors per box)
  const palette = [0xb64a2e, 0x1d6b78, 0x263955, 0xd2a03f, 0x6a3038, 0x58695f, 0xc9c2b2];
  const rand = rng(0x5a1b);
  const containerGeo = containerGeometry(2.38, 2.52, 5.9);
  const items: { x: number; y: number; z: number; color: number }[] = [];
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 8; col++) {
      const h = 1 + Math.floor(rand() * 2.6);
      for (let lvl = 0; lvl < h; lvl++) {
        items.push({ x: -3.75 + row * 2.5, y: 4.47 + 1.26 + lvl * 2.52, z: -22 + col * 6.1, color: palette[Math.floor(rand() * palette.length)] });
      }
    }
  }
  const shipCargo = new THREE.InstancedMesh(containerGeo, mats.cargo, items.length);
  const m = new THREE.Matrix4();
  const color = new THREE.Color();
  const weatherRand = rng(0x5a1b7);
  items.forEach((it, i) => {
    it.color = weatherContainerColor(it.color, weatherRand);
    m.makeTranslation(it.x, it.y, it.z);
    shipCargo.setMatrixAt(i, m);
    shipCargo.setColorAt(i, color.setHex(it.color));
  });
  shipCargo.instanceMatrix.needsUpdate = true;
  if (shipCargo.instanceColor) shipCargo.instanceColor.needsUpdate = true;
  shipCargo.castShadow = true;
  shipCargo.receiveShadow = true;
  ship.add(shipCargo);
  const shipDetails = new StampBatch();
  for (const it of items) addContainerDetails(shipDetails, it, 2.38, 2.52, 5.9);
  shipDetails.build(ship, UNIT_BOX, mats.rails, { color: true, cast: false, receive: true });

  // stern superstructure, bridge, funnel and mast
  addBox(ship, 8.4, 9.8, 8.2, 0, 4.65 + 4.9, -31.5, mats.white);
  addBox(ship, 11.4, 1.5, 3.4, 0, 14.3, -28.0, mats.white);
  addBox(ship, 11.5, 0.52, 3.46, 0, 14.42, -28.0, mats.warm, false);
  addBox(ship, 11.55, 0.26, 3.52, 0, 12.95, -28.0, mats.steel);
  addBox(ship, 2.1, 4.6, 2.8, 0, 17.0, -34.6, mats.hull);
  addBox(ship, 2.18, 0.72, 2.88, 0, 17.8, -34.6, mats.warm, false);
  for (const side of [-1, 1]) {
    addBox(ship, 0.08, 0.55, 2.4, side * 5.74, 14.35, -28.0, mats.warm, false);
    addBox(ship, 0.06, 0.6, 2.8, side * 4.24, 9.2, -30.2, mats.warm, false);
    addBox(ship, 0.06, 0.5, 2.2, side * 4.24, 11.4, -33.0, mats.warm, false);
  }
  ship.add(strut(V(0, 14.9, -33.0), V(0, 21.2, -33.0), 0.09, mats.steel));
  addBox(ship, 2.6, 0.14, 0.14, 0, 19.0, -33.0, mats.steel);
  addBox(ship, 0.18, 1.3, 0.18, 0, 21.5, -33.0, mats.red, false).scale.set(1, 1, 1);
  // deck lamps as point lights + warm panes
  const p1 = new THREE.PointLight(0xffb168, 48, 34, 1.9);
  p1.position.set(0.5, 10.5, -20);
  ship.add(p1);
  const p2 = new THREE.PointLight(0xffa45c, 42, 30, 1.9);
  p2.position.set(0, 13.0, 6);
  ship.add(p2);
}

function buildPort(parent: THREE.Group, _course: Course): void {
  const concrete = makeConcreteTexture();
  concrete.repeat.set(30, 42);
  const concreteMat = new THREE.MeshStandardNodeMaterial({ map: concrete, color: 0x8d8e8c, roughness: 0.9, metalness: 0.02 });
  const concreteDark = new THREE.MeshStandardNodeMaterial({ color: 0x545a5c, roughness: 0.9, metalness: 0.03 });
  const steel = new THREE.MeshStandardNodeMaterial({ color: 0x2b333c, roughness: 0.5, metalness: 0.65 });
  const steelDark = new THREE.MeshStandardNodeMaterial({ color: 0x161b21, roughness: 0.56, metalness: 0.6 });
  const craneOrange = new THREE.MeshStandardNodeMaterial({ color: 0xc04a2a, roughness: 0.52, metalness: 0.38 });
  const offWhite = new THREE.MeshStandardNodeMaterial({ color: 0xc6c6bf, roughness: 0.66, metalness: 0.12 });
  const darkMat = new THREE.MeshStandardNodeMaterial({ color: 0x18222c, roughness: 0.54, metalness: 0.3 });
  const redLight = new THREE.MeshBasicNodeMaterial({ color: 0xff3b2a, toneMapped: false });
  const warmLight = new THREE.MeshStandardNodeMaterial({ color: 0xffe0a8, emissive: 0xffb35e, emissiveIntensity: 3.8, roughness: 0.4 });
  const hullMat = new THREE.MeshStandardNodeMaterial({ color: 0x1a2a39, roughness: 0.6, metalness: 0.32 });
  const hullRed = new THREE.MeshStandardNodeMaterial({ color: 0x762821, roughness: 0.62, metalness: 0.2 });

  // Quayside freight props and facade detail share unit primitives and a few instanced batches.
  const poolTex = makeLightPoolTexture();
  const glowTex = makeGlowTexture();
  const paintMat = new THREE.MeshStandardNodeMaterial({ color: 0xffffff, roughness: 0.58, metalness: 0.24 });
  const matteMat = new THREE.MeshStandardNodeMaterial({ color: 0xffffff, roughness: 0.86, metalness: 0.04 });
  const pipeMat = new THREE.MeshStandardNodeMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0.55 });
  const farPanelMat = new THREE.MeshStandardNodeMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0.0 });
  const paint = new StampBatch();
  const matte = new StampBatch();
  const wheels = new StampBatch();
  const pipes = new StampBatch();
  const warmBoxes = new StampBatch();
  const farPanels = new StampBatch();
  const farWarmBoxMat = new THREE.MeshBasicNodeMaterial({ color: 0xe6a56c, toneMapped: false });
  const farDimBoxMat = new THREE.MeshBasicNodeMaterial({ color: 0xb2764f, toneMapped: false });
  const farWarm = new StampBatch();
  const farDim = new StampBatch();
  const workPoolMat = new THREE.MeshBasicNodeMaterial({
    map: poolTex,
    color: 0xffeed8,
    transparent: true,
    opacity: 0.36,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
  });
  const workPoolGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const workGlowMat = new THREE.MeshBasicNodeMaterial({
    map: glowTex,
    color: 0xffd7a0,
    transparent: true,
    opacity: 0.5,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
  });
  const workGlowGeo = new THREE.PlaneGeometry(1, 1);
  const workPools: { x: number; y: number; z: number; sx: number; sz: number; rot: number }[] = [];
  const workGlows: { x: number; y: number; z: number; rot: number }[] = [];

  // quay slab (top at y=-0.06, matching road shoulders)
  addBox(parent, 336, 1.2, 430, 154, -0.66, 47, concreteMat, false);
  addBox(parent, 1.2, 2.0, 430, -16.2, -1.0, 47, concreteDark, true);

  // harbor water: oversized so it runs under the fog to the horizon in every direction
  const waterNormal = makeWaterNormalTexture();
  waterNormal.repeat.set(128, 128); // 4800 m / 37.5 m tile, same wave scale as before
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(4800, 4800).rotateX(-Math.PI / 2),
    new THREE.MeshStandardNodeMaterial({
      color: 0x132e39,
      normalMap: waterNormal,
      normalScale: new THREE.Vector2(0.36, 0.38),
      roughness: 0.27,
      metalness: 0.45,
      envMapIntensity: 1.32,
    }),
  );
  water.position.set(-250, -1.3, 60);
  water.receiveShadow = true;
  parent.add(water);

  // dark yard pads and service aprons
  const padMat = new THREE.MeshStandardNodeMaterial({ color: 0x242a2e, roughness: 0.82, metalness: 0.05 });
  addBox(parent, 42, 0.06, 184, 34.5, -0.035, 26, padMat, false);
  addBox(parent, 35, 0.06, 48, 91, -0.035, 48, padMat, false);
  addBox(parent, 44, 0.06, 56, 92, -0.035, -45, padMat, false);
  // north staging pad on the apron visible from the Drift Bend (top -0.005 like the other pads)
  addBox(parent, 52, 0.06, 26, 62, -0.035, 212, padMat, false);

  // placement helpers for new props: local +z is the prop's forward axis, local +x its right
  const padRects: [number, number, number, number][] = [
    [13.5, 55.5, -66, 118],
    [73.5, 108.5, 24, 72],
    [70, 114, -73, -17],
    [36, 88, 199, 225],
  ];
  const groundAt = (x: number, z: number): number => {
    for (const [x0, x1, z0, z1] of padRects) if (x >= x0 && x <= x1 && z >= z0 && z <= z1) return -0.005;
    return -0.06;
  };
  const local = (x: number, z: number, yaw: number, lx: number, lz: number): [number, number] => [
    x + lx * Math.cos(yaw) + lz * Math.sin(yaw),
    z - lx * Math.sin(yaw) + lz * Math.cos(yaw),
  ];
  const localBox = (
    batch: StampBatch,
    x: number, z: number, yaw: number, gy: number,
    lx: number, ly: number, lz: number,
    w: number, h: number, d: number, color: number,
  ): void => {
    const [wx, wz] = local(x, z, yaw, lx, lz);
    batch.add(wx, gy + ly, wz, w, h, d, yaw, color);
  };
  const localWheel = (
    x: number, z: number, yaw: number, gy: number,
    lx: number, lz: number, radius: number, width: number,
  ): void => {
    const [wx, wz] = local(x, z, yaw, lx, lz);
    wheels.add(wx, gy + radius, wz, width, radius, radius, yaw, 0x15191d);
  };
  const localPipe = (
    x: number, z: number, yaw: number, gy: number,
    lx: number, ly: number, lz: number, length: number, radius: number, color: number,
  ): void => {
    const [wx, wz] = local(x, z, yaw, lx, lz);
    pipes.add(wx, gy + ly, wz, length, radius, radius, yaw, color);
  };

  // Terminal tractor (yard truck): short cab over a long rear fifth-wheel deck.
  const addTractor = (x: number, z: number, yaw: number, body: number): void => {
    const gy = groundAt(x, z);
    const trim = 0x262e35;
    const glass = 0x10161c;
    localBox(paint, x, z, yaw, gy, 0, 0.92, -0.05, 2.05, 0.42, 5.0, 0x2d353c);
    localBox(paint, x, z, yaw, gy, 0, 1.8, 1.35, 2.0, 1.6, 1.55, body);
    localBox(paint, x, z, yaw, gy, 0, 2.64, 1.3, 2.06, 0.16, 1.65, trim);
    localBox(paint, x, z, yaw, gy, 0, 2.08, 2.145, 1.75, 0.62, 0.06, glass);
    localBox(paint, x, z, yaw, gy, -1.02, 2.08, 1.25, 0.06, 0.58, 0.85, glass);
    localBox(paint, x, z, yaw, gy, 1.02, 2.08, 1.25, 0.06, 0.58, 0.85, glass);
    localBox(paint, x, z, yaw, gy, 0, 0.72, 2.44, 2.1, 0.32, 0.18, trim);
    localBox(paint, x, z, yaw, gy, 0, 1.23, -1.15, 2.1, 0.18, 2.5, trim);
    localBox(paint, x, z, yaw, gy, 0, 1.36, -0.7, 0.95, 0.1, 0.95, 0x485259);
    localBox(paint, x, z, yaw, gy, -0.93, 2.15, 0.45, 0.11, 1.9, 0.11, 0x3a434a);
    localBox(warmBoxes, x, z, yaw, gy, 0.55, 2.78, 1.15, 0.16, 0.12, 0.16, 0xffffff);
    localWheel(x, z, yaw, gy, -0.96, 1.55, 0.46, 0.28);
    localWheel(x, z, yaw, gy, 0.96, 1.55, 0.46, 0.28);
    for (const lz of [-1.35, -2.0]) {
      localWheel(x, z, yaw, gy, -0.94, lz, 0.48, 0.34);
      localWheel(x, z, yaw, gy, 0.94, lz, 0.48, 0.34);
    }
  };

  // Skeletal container chassis (no box): side rails, crossmembers, tandem bogie, landing gear.
  const addChassis = (x: number, z: number, yaw: number, frame: number): void => {
    const gy = groundAt(x, z);
    const trim = 0x3a434b;
    localBox(paint, x, z, yaw, gy, -0.72, 1.0, 0, 0.16, 0.28, 10.6, frame);
    localBox(paint, x, z, yaw, gy, 0.72, 1.0, 0, 0.16, 0.28, 10.6, frame);
    for (const lz of [-4.0, -2.0, 0, 2.0, 4.0]) {
      localBox(paint, x, z, yaw, gy, 0, 1.0, lz, 2.05, 0.12, 0.24, trim);
    }
    localBox(paint, x, z, yaw, gy, 0, 1.14, 4.65, 2.05, 0.14, 0.9, frame);
    localBox(paint, x, z, yaw, gy, 0, 0.9, 4.9, 0.25, 0.2, 0.25, trim);
    localBox(paint, x, z, yaw, gy, 0, 1.14, -3.6, 2.3, 0.2, 2.6, frame);
    localBox(paint, x, z, yaw, gy, -0.98, 1.28, -3.5, 0.34, 0.1, 1.0, trim);
    localBox(paint, x, z, yaw, gy, 0.98, 1.28, -3.5, 0.34, 0.1, 1.0, trim);
    for (const sx of [-0.95, 0.95]) {
      for (const lz of [-4.95, 4.95]) localBox(paint, x, z, yaw, gy, sx, 1.28, lz, 0.18, 0.22, 0.18, trim);
    }
    for (const sx of [-0.68, 0.68]) localBox(paint, x, z, yaw, gy, sx, 0.5, 2.6, 0.12, 1.0, 0.12, trim);
    localBox(paint, x, z, yaw, gy, 0, 0.45, 2.6, 1.45, 0.08, 0.08, trim);
    localBox(paint, x, z, yaw, gy, 0, 0.85, -5.35, 2.2, 0.2, 0.1, trim);
    localBox(paint, x, z, yaw, gy, -0.8, 0.86, -5.41, 0.25, 0.12, 0.05, 0xc24a30);
    localBox(paint, x, z, yaw, gy, 0.8, 0.86, -5.41, 0.25, 0.12, 0.05, 0xc24a30);
    for (const lz of [-3.2, -4.0]) {
      localWheel(x, z, yaw, gy, -0.96, lz, 0.5, 0.36);
      localWheel(x, z, yaw, gy, 0.96, lz, 0.5, 0.36);
    }
  };

  // Utility kiosk with lit service window, door, roof unit and a warm strip under the eave.
  const addKiosk = (x: number, z: number, yaw: number, wall: number): void => {
    const gy = groundAt(x, z);
    const trim = 0x1b232b;
    localBox(matte, x, z, yaw, gy, 0, 0.09, 0, 3.5, 0.18, 4.3, 0x555c5e);
    localBox(paint, x, z, yaw, gy, 0, 1.405, 0, 3.0, 2.45, 3.7, wall);
    localBox(paint, x, z, yaw, gy, 0, 2.72, 0, 3.5, 0.18, 4.2, trim);
    localBox(paint, x, z, yaw, gy, 0.65, 3.06, -0.6, 1.0, 0.5, 0.85, 0x3b454d);
    localBox(paint, x, z, yaw, gy, 1.51, 1.2, 0.55, 0.07, 1.95, 0.9, 0x1a242b);
    localBox(paint, x, z, yaw, gy, 0, 2.29, 1.92, 1.5, 0.08, 0.35, trim);
    localBox(warmBoxes, x, z, yaw, gy, 0, 1.95, 1.87, 1.25, 0.5, 0.06, 0xffffff);
    localBox(warmBoxes, x, z, yaw, gy, -1.52, 2.4, -0.3, 0.06, 0.16, 2.2, 0xffffff);
    localBox(warmBoxes, x, z, yaw, gy, 1.52, 2.4, -0.3, 0.06, 0.16, 2.2, 0xffffff);
    localBox(warmBoxes, x, z, yaw, gy, 1.55, 2.42, 0.55, 0.06, 0.12, 0.4, 0xffffff);
  };

  // Low pipe rack holding two stacked rows of steel/coated pipe.
  const addPipeRack = (x: number, z: number, yaw: number, paletteShift: number): void => {
    const gy = groundAt(x, z);
    const steel = 0x39434b;
    for (const sx of [-1.9, 1.9]) {
      for (const lz of [-0.72, 0.72]) localBox(paint, x, z, yaw, gy, sx, 0.725, lz, 0.16, 1.45, 0.16, steel);
      for (const ly of [0.68, 1.22]) localBox(paint, x, z, yaw, gy, sx, ly, 0, 0.14, 0.14, 1.75, steel);
    }
    const cols = [0x58646b, 0x7a4a3a, 0x2f5960, 0x8a7b63];
    for (let k = 0; k < 3; k++) localPipe(x, z, yaw, gy, 0, 0.97, -0.48 + k * 0.48, 5.2, 0.22, cols[(k + paletteShift) % cols.length]);
    for (let k = 0; k < 2; k++) localPipe(x, z, yaw, gy, 0, 1.35, -0.24 + k * 0.48, 5.2, 0.22, cols[(k + paletteShift + 1) % cols.length]);
  };

  // Pallet stacks and crates grouped by service doors / racks.
  const addPalletCluster = (x: number, z: number, yaw: number, variant: number): void => {
    const gy = groundAt(x, z);
    const wood = 0x6e563e;
    const darkWood = 0x594532;
    const crateCols = [0x8c6a4a, 0x6e6658, 0x5f6d70, 0x857a63, 0x4b5a63];
    const palletOffsets: [number, number, number][] =
      variant === 0 ? [[0, 0, 0], [1.55, 0.2, 0.2]] : variant === 1 ? [[0, 0, 0], [-0.2, 1.5, -0.15], [1.55, 0.25, 0.1]] : [[0, 0, 0], [1.5, 0.1, 0.15]];
    palletOffsets.forEach(([ox, oz, or], pi) => {
      const px = x + ox;
      const pz = z + oz;
      const pyaw = yaw + or;
      localBox(matte, px, pz, pyaw, gy, 0, 0.105, 0, 1.3, 0.09, 1.1, wood);
      for (const lx of [-0.5, 0, 0.5]) localBox(matte, px, pz, pyaw, gy, lx, 0.03, 0, 0.14, 0.06, 1.02, darkWood);
      const c1 = crateCols[(variant + pi) % crateCols.length];
      const c2 = crateCols[(variant + pi + 2) % crateCols.length];
      // crates sit inside the 1.3 × 1.1 deck with a gap and never intersect each other
      if ((variant + pi) % 2 === 0) {
        localBox(matte, px, pz, pyaw, gy, -0.22, 0.15 + 0.33, 0, 0.76, 0.66, 0.78, c1);
        localBox(matte, px, pz, pyaw, gy, 0.40, 0.15 + 0.23, 0.16, 0.42, 0.46, 0.55, c2);
        localBox(matte, px, pz, pyaw, gy, -0.20, 0.15 + 0.66 + 0.21, 0.02, 0.64, 0.42, 0.64, c2);
      } else {
        localBox(matte, px, pz, pyaw, gy, -0.19, 0.15 + 0.28, 0, 0.82, 0.56, 0.86, c1);
        localBox(matte, px, pz, pyaw, gy, 0.43, 0.15 + 0.23, 0.12, 0.36, 0.46, 0.58, c2);
        localBox(matte, px, pz, pyaw, gy, -0.19, 0.15 + 0.56 + 0.2, 0, 0.70, 0.4, 0.66, c2);
      }
    });
  };

  // Floodlight mast: concrete shoe, steel pole, crossarm with three warm heads and a grouped pool.
  const addWorkMast = (x: number, z: number, yaw: number, height = 9.5, reach = 2.8): void => {
    const gy = groundAt(x, z);
    const steel = 0x2b333b;
    localBox(paint, x, z, yaw, gy, 0, 0.2, 0, 0.9, 0.4, 0.9, 0x4b5257);
    localBox(paint, x, z, yaw, gy, 0, height / 2, 0, 0.22, height, 0.22, steel);
    localBox(paint, x, z, yaw, gy, 0, height - 0.15, 0, reach, 0.15, 0.2, steel);
    localBox(paint, x, z, yaw, gy, 0, 5.2, 0, 0.32, 0.5, 0.28, 0x373f46);
    for (const lx of [-reach * 0.34, 0, reach * 0.34]) {
      localBox(paint, x, z, yaw, gy, lx, height - 0.32, 0, 0.58, 0.12, 0.5, steel);
      localBox(warmBoxes, x, z, yaw, gy, lx, height - 0.47, 0, 0.48, 0.2, 0.36, 0xffffff);
    }
    workPools.push({ x, y: gy + 0.014, z, sx: 22, sz: 17, rot: yaw });
    workGlows.push({ x, y: gy + height - 0.42, z, rot: yaw });
  };

  // North apron staging cluster (seen on the large quay apron from the Drift Bend)
  addWorkMast(42.0, 202.5, 0.0);
  addWorkMast(84.5, 213.5, 0.2);
  addKiosk(45.0, 213.0, -2.6, 0x5b6a66);
  addKiosk(77.0, 203.5, -2.2, 0x6c7069);
  addTractor(51.0, 208.5, -2.5, 0xa9743c);
  addTractor(56.0, 208.0, -2.5, 0x3f6268);
  addTractor(61.0, 208.5, -2.5, 0x8a7c5c);
  addChassis(58.0, 219.5, Math.PI / 2, 0x3b5366);
  addChassis(72.0, 219.5, Math.PI / 2, 0x6d3b2e);
  addPipeRack(67.5, 211.5, 0, 0);
  addPipeRack(77.0, 209.5, 0, 2);
  addPalletCluster(39.5, 212.5, 0.15, 0);
  addPalletCluster(47.5, 202.5, -0.1, 1);
  addPalletCluster(70.5, 201.5, 0.3, 2);
  addPalletCluster(62.0, 223.3, 0.0, 0);
  addPalletCluster(82.2, 204.5, -0.2, 1);

  // Grid-side service staging: a parked tractor + skeletal chassis in the open yard cross-lane,
  // with a kiosk, pallet group and floodlight mast on the pad just outside the container rows.
  addTractor(22.0, 37.5, Math.PI / 2, 0x9a6c3c);
  addChassis(23.2, 41.5, Math.PI / 2, 0x3e5263);
  addKiosk(37.0, 37.0, -2.5, 0x596a66);
  addWorkMast(35.4, 43.8, 0.0, 9.2, 2.6);
  addPalletCluster(33.0, 41.8, 0.15, 1);

  // concrete quay bollards
  const bollardGeo = new THREE.CylinderGeometry(0.2, 0.28, 0.62, 10);
  const bollards = new THREE.InstancedMesh(bollardGeo, steelDark, 31);
  const bm = new THREE.Matrix4();
  for (let i = 0; i < 31; i++) {
    bm.makeTranslation(-14.9, 0.26, -122 + i * 11.5);
    bollards.setMatrixAt(i, bm);
  }
  bollards.castShadow = true;
  parent.add(bollards);

  // cranes and moored freighter
  const craneMats = { orange: craneOrange, steel, white: offWhite, dark: darkMat, red: redLight, warm: warmLight };
  buildCrane(parent, -9.0, 20, 43, 0, craneMats);
  buildCrane(parent, -9.0, 65, 45, 1, craneMats);
  buildCrane(parent, -9.0, 106, 42, 2, craneMats);
  const rails = new THREE.MeshStandardNodeMaterial({ roughness: 0.7, metalness: 0.2 });
  const cargo = new THREE.MeshStandardNodeMaterial({ map: makeContainerTexture(), roughness: 0.65, metalness: 0.18 });
  buildShip(parent, { hull: hullMat, red: hullRed, white: offWhite, dark: darkMat, warm: warmLight, steel, cargo, rails });

  // container yard: one instanced mesh, per-instance colors, varied stack heights and lanes
  const palette = [0xb84b2f, 0x1b707c, 0x243752, 0xd3a13c, 0x6e3138, 0x53675a, 0xcfc7b6, 0x3c5b86, 0x9a5a2e];
  const rand = rng(0xc07a);
  const yardGeo = containerGeometry(2.44, 2.56, 6.06);
  const yardItems: { x: number; y: number; z: number; rot: number; color: number }[] = [];
  for (let row = 0; row < 6; row++) {
    for (let col = 0; col < 28; col++) {
      if (col % 8 === 6 || col % 8 === 7) continue; // cross lanes
      if (row === 3 && col % 9 === 4) continue;
      const stack = Math.floor(rand() * 3.4);
      if (stack === 0) continue;
      const x = 16.8 + row * 2.62;
      const z = -52 + col * 6.2;
      const rot = row === 5 && col % 8 < 3 ? Math.PI / 2 : 0;
      for (let lvl = 0; lvl < Math.min(3, stack); lvl++) {
        yardItems.push({ x, y: 0.02 + 1.28 + lvl * 2.58, z, rot, color: palette[Math.floor(rand() * palette.length)] });
      }
    }
  }
  const yard = new THREE.InstancedMesh(yardGeo, cargo, yardItems.length);
  const ym = new THREE.Matrix4();
  const yq = new THREE.Quaternion();
  const ys = new THREE.Vector3(1, 1, 1);
  const yp = new THREE.Vector3();
  const yc = new THREE.Color();
  const weatherRand = rng(0xc07a7);
  yardItems.forEach((it, i) => {
    it.color = weatherContainerColor(it.color, weatherRand);
    yp.set(it.x, it.y, it.z);
    yq.setFromAxisAngle(V(0, 1, 0), it.rot);
    ym.compose(yp, yq, ys);
    yard.setMatrixAt(i, ym);
    yard.setColorAt(i, yc.setHex(it.color));
  });
  yard.instanceMatrix.needsUpdate = true;
  if (yard.instanceColor) yard.instanceColor.needsUpdate = true;
  yard.castShadow = true;
  yard.receiveShadow = true;
  parent.add(yard);
  const yardDetails = new StampBatch();
  for (const it of yardItems) addContainerDetails(yardDetails, it, 2.44, 2.56, 6.06);
  yardDetails.build(parent, UNIT_BOX, rails, { color: true, cast: false, receive: true });

  // warehouse A-4 with gable roof, loading doors, warm strip windows and a facade sign
  const warehouse = new THREE.Group();
  warehouse.position.set(88, 0, 50);
  parent.add(warehouse);
  const wallMat = new THREE.MeshStandardNodeMaterial({ color: 0x4e5b66, roughness: 0.78, metalness: 0.14 });
  const roofMat = new THREE.MeshStandardNodeMaterial({ color: 0x303a43, roughness: 0.58, metalness: 0.38 });
  addBox(warehouse, 18, 9.2, 41, 0, 4.55, 0, wallMat);
  const roofA = addBox(warehouse, 10.1, 0.38, 42.3, -4.85, 9.95, 0, roofMat);
  roofA.rotation.z = 0.22;
  const roofB = addBox(warehouse, 10.1, 0.38, 42.3, 4.85, 9.95, 0, roofMat);
  roofB.rotation.z = -0.22;
  for (let k = -2; k <= 2; k++) {
    addBox(warehouse, 0.14, 5.0, 5.2, -9.06, 2.5, k * 7.4, darkMat, false);
    addBox(warehouse, 0.12, 0.5, 3.4, -9.05, 6.25, k * 7.4, warmLight, false);
  }
  addBox(warehouse, 0.07, 0.6, 3.0, -9.04, 8.1, -14, warmLight, false);
  addBox(warehouse, 0.07, 0.6, 3.0, -9.04, 8.1, 14, warmLight, false);
  const signTex = makeWarehouseSignTexture("HARBOR WORKS  A-4", "#ffb14d");
  const facadeSign = new THREE.Mesh(
    new THREE.PlaneGeometry(6.6, 1.65),
    new THREE.MeshBasicNodeMaterial({ map: signTex, toneMapped: false }),
  );
  facadeSign.position.set(-9.13, 7.45, -14);
  facadeSign.rotation.y = -Math.PI / 2;
  warehouse.add(facadeSign);
  // rooftop vents
  for (const z of [-12, 0, 12]) {
    addBox(warehouse, 1.5, 1.0, 2.2, 2.5, 10.75, z, steel, false);
  }

  // fuel / oil tank farm
  const tankMat = new THREE.MeshStandardNodeMaterial({ color: 0xb7bdba, roughness: 0.42, metalness: 0.42, envMapIntensity: 1.2 });
  const tankBand = new THREE.MeshStandardNodeMaterial({ color: 0x6a3a2a, roughness: 0.62, metalness: 0.24 });
  for (const [tx, tz, tr, th] of [[84, -38, 6.2, 10.5], [101, -38, 6.2, 10.5], [84, -55, 6.2, 10.5], [101, -55, 6.2, 10.5], [118, -47, 4.6, 8.2]] as [number, number, number, number][]) {
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(tr, tr, th, 24), tankMat);
    tank.position.set(tx, th / 2 + 0.0, tz);
    tank.castShadow = true;
    tank.receiveShadow = true;
    parent.add(tank);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(tr + 0.05, tr + 0.05, 0.5, 24), tankBand);
    band.position.set(tx, th * 0.72, tz);
    parent.add(band);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(tr * 0.35, tr * 0.5, 0.4, 16), steel);
    cap.position.set(tx, th + 0.2, tz);
    parent.add(cap);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), redLight);
    beacon.position.set(tx + tr * 0.35, th + 0.3, tz);
    parent.add(beacon);
  }
  // containment wall around the tank farm
  addBox(parent, 44, 0.85, 0.45, 96, 0.36, -29, concreteDark, false);
  addBox(parent, 44, 0.85, 0.45, 96, 0.36, -65, concreteDark, false);
  addBox(parent, 0.45, 0.85, 36, 74, 0.36, -47, concreteDark, false);
  addBox(parent, 0.45, 0.85, 36, 118, 0.36, -47, concreteDark, false);

  // breakwater lighthouse at the hairpin headland
  const lighthouse = new THREE.Group();
  lighthouse.position.set(214, -0.04, 142);
  parent.add(lighthouse);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(12, 13.5, 1.6, 20), concreteDark);
  base.position.y = 0.2;
  base.receiveShadow = true;
  lighthouse.add(base);
  const bands = [0xc9c5b8, 0x8f2f29, 0xd2cec2, 0x8f2f29, 0xd8d4c9];
  let y = 1.0;
  let r0 = 2.15;
  for (let k = 0; k < bands.length; k++) {
    const h = k === 0 ? 4.6 : 3.1;
    const r1 = r0 - 0.19;
    const seg = new THREE.Mesh(
      new THREE.CylinderGeometry(r1, r0, h, 20),
      new THREE.MeshStandardNodeMaterial({ color: bands[k], roughness: 0.68, metalness: 0.08 }),
    );
    seg.position.y = y + h / 2;
    seg.castShadow = true;
    lighthouse.add(seg);
    y += h;
    r0 = r1;
  }
  const gallery = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.75, 0.25, 20), steel);
  gallery.position.y = y + 0.12;
  lighthouse.add(gallery);
  const lanternMat = new THREE.MeshStandardNodeMaterial({ color: 0xffe9bc, emissive: 0xffc06a, emissiveIntensity: 6, roughness: 0.2 });
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 1.6, 16), lanternMat);
  lantern.position.y = y + 1.05;
  lighthouse.add(lantern);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(1.45, 1.7, 16), darkMat);
  cap.position.y = y + 2.75;
  lighthouse.add(cap);
  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 8), redLight);
  finial.position.y = y + 3.7;
  lighthouse.add(finial);
  const halo = new THREE.Mesh(
    new THREE.SphereGeometry(2.2, 16, 10),
    new THREE.MeshBasicNodeMaterial({ color: 0xffc37a, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
  );
  halo.position.y = y + 1.05;
  lighthouse.add(halo);
  const beacon = new THREE.PointLight(0xffc27a, 90, 60, 1.9);
  beacon.position.set(0, y + 1.2, 0);
  lighthouse.add(beacon);
  // revetment rocks
  const rockGeo = new THREE.DodecahedronGeometry(1, 0);
  const rocks = new THREE.InstancedMesh(rockGeo, concreteDark, 22);
  const rr = rng(0x70cc);
  const rm = new THREE.Matrix4();
  const rq = new THREE.Quaternion();
  const rs = new THREE.Vector3();
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2 + rr() * 0.2;
    const rad = 14.2 + rr() * 3.2;
    rq.setFromAxisAngle(V(0, 1, 0), rr() * 3);
    rs.set(1.6 + rr() * 2.2, 1.0 + rr() * 1.3, 1.6 + rr() * 2.2);
    rm.compose(V(Math.cos(a) * rad, 0.2 + rr() * 0.4, Math.sin(a) * rad), rq, rs);
    rocks.setMatrixAt(i, rm);
  }
  rocks.instanceMatrix.needsUpdate = true;
  lighthouse.add(rocks);

  // distant warehouse silhouettes across the harbor, grounded on wharf plinths with layered
  // roof monitors, pilasters, string courses, two rows of warm windows and loading bays.
  const farMat = new THREE.MeshStandardNodeMaterial({ color: 0x2d3848, roughness: 0.95, metalness: 0.0 });
  const silhouettes: [number, number, number, number, number][] = [
    [-180, 340, 62, 20, 58], [-235, 290, 44, 15, 36], [-120, 405, 80, 26, 48],
    [-280, 390, 52, 32, 46], [-95, 300, 26, 11, 24], [165, 360, 76, 22, 46],
    [240, 320, 40, 16, 34], [-330, 200, 56, 18, 62],
  ];
  const farRand = rng(0xfa4ad);
  for (const [sx, sz, sw, sh, sd] of silhouettes) {
    addBox(parent, sw, sh, sd, sx, sh / 2 - 0.1, sz, farMat, false);
    farPanels.add(sx, -0.82, sz, sw + 6, 1.95, sd + 4, 0, 0x1a232f);
    farPanels.add(sx, sh + 0.58, sz, sw * 0.56, 1.5, sd * 0.45, 0, 0x263242);
    farPanels.add(sx + sw * 0.18, sh + 1.45, sz - sd * 0.05, sw * 0.2, 0.7, sd * 0.25, 0, 0x1f2a38);
    const faceZ = sz - sd / 2 - 0.12;
    for (const frac of [0.42, 0.86]) farPanels.add(sx, sh * frac, faceZ, sw + 0.3, 0.48, 0.3, 0, 0x3a495d);
    const pilasterCount = Math.max(2, Math.floor(sw / 9));
    for (let k = 0; k <= pilasterCount; k++) {
      farPanels.add(sx - sw / 2 + (k / pilasterCount) * sw, sh * 0.47, faceZ - 0.02, 0.55, sh * 0.92, 0.38, 0, 0x202b39);
    }
    for (let row = 0; row < 2; row++) {
      const y = sh * (row === 0 ? 0.7 : 0.54);
      const segments = Math.max(2, Math.floor(sw / 13) - row * 2);
      const span = (sw - 8) / segments;
      for (let k = 0; k < segments; k++) {
        if (farRand() < 0.12) continue;
        const x = sx - sw / 2 + 4 + (k + 0.5) * span + (farRand() - 0.5) * 1.2;
        const w = Math.min(span * 0.62, 3.4 + farRand() * 2.6);
        const h = row === 0 ? 1.0 + farRand() * 0.5 : 0.7 + farRand() * 0.3;
        (farRand() < 0.68 ? farWarm : farDim).add(x, y, faceZ - 0.08, w, h, 0.2, 0, 0xffffff);
      }
    }
    const bays = Math.max(2, Math.floor(sw / 22));
    for (let k = 0; k < bays; k++) {
      const x = sx - sw / 2 + (k + 0.5) * (sw / bays);
      farPanels.add(x, sh * 0.14, faceZ - 0.08, 4.6, sh * 0.22, 0.25, 0, 0x141c26);
      farPanels.add(x, sh * 0.26, faceZ - 0.2, 5.2, 0.32, 0.5, 0, 0x2c394a);
      if (k % 2 === 0) farDim.add(x, sh * 0.11, faceZ - 0.22, 2.4, 0.7, 0.16, 0, 0xffffff);
    }
  }
  // ---- far shore: layered fbm ridgelines, a lit low-rise city band and lattice cranes ----
  // Everything sits on an arc around the harbor centre, behind the existing far warehouses
  // (radius <= 410) and well clear of the track/quay. phi is measured from +z toward +x.
  const shoreC = { x: -60, z: 60 };
  const arcA0 = -1.92;
  const arcA1 = 1.4;
  const shorePos: number[] = [];
  const shoreCol: number[] = [];
  const shoreIdx: number[] = [];
  const col = (hex: number): THREE.Color => new THREE.Color(hex);
  const addBand = (cols: number, rows: (i: number, u: number) => [number, number, THREE.Color][]): void => {
    const base = shorePos.length / 3;
    let nr = 0;
    for (let i = 0; i <= cols; i++) {
      const u = i / cols;
      const phi = arcA0 + u * (arcA1 - arcA0);
      const sp = Math.sin(phi);
      const cp = Math.cos(phi);
      const rs = rows(i, u);
      nr = rs.length;
      for (const [rad, y, c] of rs) {
        shorePos.push(shoreC.x + rad * sp, y, shoreC.z + rad * cp);
        shoreCol.push(c.r, c.g, c.b);
      }
    }
    for (let i = 0; i < cols; i++) {
      for (let r = 0; r < nr - 1; r++) {
        const a = base + i * nr + r;
        const b = a + nr;
        shoreIdx.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
  };
  const makeNoise1 = (seed: number): ((x: number) => number) => {
    const nr = rng(seed);
    const lat: number[] = [];
    for (let i = 0; i < 256; i++) lat.push(nr());
    return (x: number): number => {
      const i = Math.floor(x);
      const f = x - i;
      const t = f * f * (3 - 2 * f);
      return lat[i & 255] * (1 - t) + lat[(i + 1) & 255] * t;
    };
  };
  // Keep small spurs independent of the broad landform so warped valleys don't become plateaus.
  const addRidge = (rad: number, seed: number, hMin: number, hMax: number, cols: number, jag: number, topHex: number, footHex: number): void => {
    const noise = makeNoise1(seed);
    const jr = rng(seed ^ 0x9e37);
    const top = col(topHex);
    const foot = col(footHex);
    const mid = top.clone().lerp(foot, 0.55);
    addBand(cols, (_i, u) => {
      let acc = 0;
      let ridged = 0;
      let amp = 0.5;
      let tot = 0;
      const warp = 0.08 * (noise(u * 4.1 + 41.3) - 0.5);
      for (let o = 0; o < 5; o++) {
        const v = noise((u + warp) * 6.7 * (1 << o) + o * 19.7);
        acc += amp * v;
        const rr = 1 - Math.abs(2 * v - 1);
        ridged += amp * rr * rr;
        tot += amp;
        amp *= o < 2 ? 0.5 : 0.38;
      }
      const s = (0.7 * acc + 0.3 * ridged) / tot;
      const spurs = 9 * (noise(72 * u + 73) - 0.5) + 4 * (noise(193 * u + 98) - 0.5);
      const e = Math.min(u, 1 - u) / 0.07;
      const taper = e >= 1 ? 1 : e * e * (3 - 2 * e);
      // sparse, irregular scrub instead of a tooth on every other column
      const treeTop = jag > 0 && jr() < 0.3 ? jag * (0.3 + 0.7 * jr()) : 0;
      const h = -4 + (hMin + 4 + s * (hMax - hMin) + spurs + treeTop) * taper;
      return [[rad, h, top], [rad, Math.min(12, (h - 6) / 2), mid], [rad, -6, foot]];
    });
  };
  // R19: unfogged hand-set aerial-perspective ladder (far = lightest/haziest)
  // R22: far ridge toned warm/neutral into the dusk haze; near layers retain more contrast.
  addRidge(700, 0x71d9e1, 46, 104, 540, 0, 0xa48a96, 0xb3969e);
  addRidge(612, 0x2b3c4d, 34, 86, 420, 0, 0x8f7887, 0xa58b96);
  addRidge(525, 0x5f1a07, 22, 62, 700, 1.6, 0x776777, 0x977f8b);
  // far-shore land strip with a dark seawall; its outer edge tucks behind the nearest ridge wall
  // R20: hazed so the shoreline no longer cuts a ruler-straight near-black line
  const landTop = col(0x4d4250);
  const seaWall = col(0x3d3442);
  addBand(240, () => [[530, 0.8, landTop], [446, 0.8, landTop], [446, -2.4, seaWall]]);
  const shoreGeo = new THREE.BufferGeometry();
  shoreGeo.setAttribute("position", new THREE.Float32BufferAttribute(shorePos, 3));
  shoreGeo.setAttribute("color", new THREE.Float32BufferAttribute(shoreCol, 3));
  shoreGeo.setIndex(shoreIdx);
  const shore = new THREE.Mesh(shoreGeo, new THREE.MeshBasicNodeMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false, toneMapped: false }));
  shore.name = "far-shore-ridges";
  parent.add(shore);

  // Separate the lit and shaded faces without putting the far skyline back into dense fog.
  const cityLights = new StampBatch();
  const cityBodies = new StampBatch();
  const cityBox = new THREE.BoxGeometry(1, 1, 1);
  const cityPos = cityBox.getAttribute("position"), cityNorm = cityBox.getAttribute("normal");
  const faceTint: number[] = [];
  for (let i = 0; i < cityPos.count; i++) {
    const haze = 0.5 - cityPos.getY(i);
    const face = 0.89 + 0.22 * cityNorm.getX(i);
    faceTint.push(face + 0.49 * haze, face + 0.34 * haze, face + 0.22 * haze);
  }
  cityBox.setAttribute("color", new THREE.Float32BufferAttribute(faceTint, 3));
  const cityBodyMat = new THREE.MeshBasicNodeMaterial({ vertexColors: true, fog: false, toneMapped: false });
  const cityLightMat = new THREE.MeshBasicNodeMaterial({ color: 0xffffff, fog: false, toneMapped: false });
  const roofR = rng(0x7001f);
  // R20: unfogged bodies blended toward the local mauve haze (more at street level) so the city sits at
  // depth instead of reading as near-black cut-outs (R19 review)
  const cityBody = (x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw: number, hex: number): void =>
    cityBodies.add(x, y, z, sx, sy, sz, yaw, mixHex(hex, 0x8a7286, 0.38 - 0.12 * Math.min(1, y / 50)));
  const cityR = rng(0xc17e5);
  const bodyCols = [0x2a2938, 0x34313f, 0x3e3a4c, 0x302c3a, 0x453f50, 0x37303c];
  const winCols = [0xffb865, 0xffc47a, 0xffdca0, 0xffb865, 0xa8d4ff, 0xffa24d];
  const windowR = rng(0x41a07);
  const facadeWindows = (px: number, pz: number, yaw: number, w: number, d: number, h: number, lit: number, body: number): void => {
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const tx = Math.cos(yaw);
    const tz = -Math.sin(yaw);
    const cols = Math.max(2, Math.floor((w - 3) / 2.7));
    const rows = Math.max(1, Math.floor((h - 3) / 3.35));
    const sp = (w - 3) / cols;
    const off = d / 2 + 0.15;
    // R18: one dominant tint per building, whole floors dark, irregular occupancy
    const tint = winCols[Math.floor(cityR() * winCols.length)];
    for (let r = 0; r < rows; r++) {
      const y = 3.2 + r * 3.35;
      cityBody(px, y, pz, w + 0.16, 1.54, d + 0.16, yaw, shadeHex(body, 0.78));
      if (windowR() < 0.17) continue;
      const floorLit = lit * (0.72 + windowR());
      for (let c = 0; c < cols; c++) {
        if (windowR() > floorLit) continue;
        const lx = (c - (cols - 1) / 2) * sp;
        const wc = windowR() < 0.8 ? tint : winCols[Math.floor(windowR() * winCols.length)];
        cityLights.add(px + fx * off + tx * lx, y, pz + fz * off + tz * lx, 1.68, 1.12, 0.3, yaw, shadeHex(wc, 0.53 + 0.34 * windowR()));
      }
    }
  };
  let bphi = arcA0 + 0.09;
  while (bphi < arcA1 - 0.09) {
    const downtown = bphi > -0.12 && bphi < 0.42;
    const rad = 458 + cityR() * 34;
    const w = 12 + cityR() * 22;
    const d = 12 + cityR() * 16;
    const h = downtown ? 18 + cityR() * cityR() * 30 : 7 + cityR() * 12;
    const px = shoreC.x + rad * Math.sin(bphi);
    const pz = shoreC.z + rad * Math.cos(bphi);
    const yaw = bphi + Math.PI; // facade faces the harbor centre
    const bodyHex = shadeHex(bodyCols[Math.floor(cityR() * bodyCols.length)], 0.78 + 0.4 * roofR());
    cityBody(px, 0.8 + h / 2 - 0.3, pz, w, h, d, yaw, bodyHex);
    cityBody(px, 0.8 + h + 0.9, pz, w * 0.45, 1.8, d * 0.5, yaw, shadeHex(bodyHex, 0.72));
    if (roofR() < 0.55) {
      const sb = (roofR() - 0.5) * w * 0.35;
      const sh = 2.5 + roofR() * (downtown ? 9 : 4);
      cityBody(px + Math.cos(yaw) * sb, 0.8 + h + sh / 2 - 0.2, pz - Math.sin(yaw) * sb, w * 0.62, sh, d * 0.6, yaw, shadeHex(bodyHex, 0.88));
    }
    facadeWindows(px, pz, yaw, w, d, h, 0.18 + cityR() * 0.3, bodyHex);
    if (downtown && cityR() < 0.35) {
      const ah = 8 + cityR() * 8;
      cityBody(px, 0.8 + h + ah / 2, pz, 0.5, ah, 0.5, 0, 0x1e1c28);
      cityLights.add(px, 0.8 + h + ah + 0.4, pz, 0.9, 0.9, 0.9, 0, 0xff2a1a);
    }
    bphi += (w + 2 + cityR() * 9) / rad;
  }
  // tall lit towers with aviation lights
  // R18: towers pushed further back and capped near the crane-top line (R17: read as near buildings);
  // hazier body colour so they sit in the same aerial perspective as the ridges
  for (const [tp, tr, tw, th, tc, sign] of [
    [-0.62, 505, 15, 58, 0x4a4560, 0], [-0.24, 512, 13, 66, 0x3f3b52, 0x8fd4ff],
    [0.06, 498, 17, 72, 0x544d68, 0xffc27a], [0.19, 508, 14, 52, 0x3a3649, 0],
    [0.52, 502, 16, 60, 0x4c4660, 0xff8a66], [0.98, 510, 14, 50, 0x413c54, 0x9fe6c8],
  ] as [number, number, number, number, number, number][]) {
    const px = shoreC.x + tr * Math.sin(tp);
    const pz = shoreC.z + tr * Math.cos(tp);
    const yaw = tp + Math.PI;
    cityBody(px, 0.8 + th / 2 - 0.3, pz, tw, th, tw, yaw, tc);
    cityBody(px, 0.8 + th + 1.5, pz, tw * 0.6, 3, tw * 0.6, yaw, shadeHex(tc, 0.6));
    facadeWindows(px, pz, yaw, tw, tw, th, 0.32, tc);
    const tx = Math.cos(yaw);
    const tz = -Math.sin(yaw);
    const tfx = Math.sin(yaw);
    const tfz = Math.cos(yaw);
    // R19: warm crown strip on every tower and a lit landmark sign on four
    cityLights.add(px + tfx * (tw / 2 + 0.2), 0.8 + th - 1.0, pz + tfz * (tw / 2 + 0.2), tw * 0.8, 0.8, 0.3, yaw, 0xccb38d);
    if (sign !== 0) {
      cityLights.add(px + tfx * (tw / 2 + 0.3), 0.8 + th * 0.72, pz + tfz * (tw / 2 + 0.3), tw * 0.55, 2.6, 0.3, yaw, sign);
    }
    for (const sgn of [-1, 1]) {
      cityLights.add(px + tx * sgn * tw * 0.4, 0.8 + th + 3.4, pz + tz * sgn * tw * 0.4, 1.0, 1.0, 1.0, 0, 0xff2a1a);
    }
    cityLights.add(px, 0.8 + th * 0.55, pz, 1.0, 1.0, 1.0, 0, 0xff2a1a);
  }
  // chimneys
  for (const [cp, cr, chh] of [[-0.9, 470, 70], [-0.84, 476, 64], [1.12, 490, 74]] as [number, number, number][]) {
    const px = shoreC.x + cr * Math.sin(cp);
    const pz = shoreC.z + cr * Math.cos(cp);
    cityBody(px, 0.8 + chh / 2 - 0.3, pz, 4.4, chh, 4.4, cp + Math.PI, 0x353140);
    cityLights.add(px, 0.8 + chh + 0.6, pz, 1.0, 1.0, 1.0, 0, 0xff2a1a);
    cityLights.add(px, 0.8 + chh * 0.6, pz, 1.0, 1.0, 1.0, 0, 0xff2a1a);
  }
  // seawall street lamps (sodium with the odd cool white) and a sparser second row inland
  let lampN = 0;
  for (let a = arcA0 + 0.03; a < arcA1 - 0.03; a += 0.0215) {
    lampN++;
    if (cityR() < 0.1) continue;
    const warmLamp = cityR() < 0.8 ? 0xffa24d : 0xc8e4ff;
    cityLights.add(shoreC.x + 449 * Math.sin(a), 4.5, shoreC.z + 449 * Math.cos(a), 0.8, 0.8, 0.8, 0, warmLamp);
    if (lampN % 3 === 0) cityLights.add(shoreC.x + 505 * Math.sin(a), 4.5, shoreC.z + 505 * Math.cos(a), 0.8, 0.8, 0.8, 0, 0xffa24d);
  }

  // distant lattice cranes: thin truss beams (merged, one draw) instead of stubby boxes
  const cranePos: number[] = [];
  const craneIdx: number[] = [];
  const beam = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, t: number): void => {
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-4) return;
    const ux = dx / len;
    const uy = dy / len;
    const uz = dz / len;
    let rx = 0;
    let rz = 1;
    if (Math.abs(uz) > 0.9) {
      rx = 1;
      rz = 0;
    }
    let pxx = uy * rz;
    let pyy = uz * rx - ux * rz;
    let pzz = -uy * rx;
    const pl = Math.hypot(pxx, pyy, pzz);
    pxx = (pxx / pl) * t * 0.5;
    pyy = (pyy / pl) * t * 0.5;
    pzz = (pzz / pl) * t * 0.5;
    const qx = uy * pzz - uz * pyy;
    const qy = uz * pxx - ux * pzz;
    const qz = ux * pyy - uy * pxx;
    const base = cranePos.length / 3;
    for (const [ox, oy, oz] of [[ax, ay, az], [bx, by, bz]]) {
      cranePos.push(
        ox - pxx - qx, oy - pyy - qy, oz - pzz - qz,
        ox + pxx - qx, oy + pyy - qy, oz + pzz - qz,
        ox + pxx + qx, oy + pyy + qy, oz + pzz + qz,
        ox - pxx + qx, oy - pyy + qy, oz - pzz + qz,
      );
    }
    for (let k = 0; k < 4; k++) {
      const k1 = (k + 1) % 4;
      craneIdx.push(base + k, base + k1, base + 4 + k, base + k1, base + 4 + k1, base + 4 + k);
    }
  };
  for (const [cx, cz, H, L] of [[-190, 330, 46, 50], [-138, 388, 52, 56], [-260, 345, 40, 44]] as [number, number, number, number][]) {
    const B = (x1: number, y1: number, z1: number, x2: number, y2: number, z2: number, t: number): void => beam(cx + x1, y1, cz + z1, cx + x2, y2, cz + z2, t);
    const tipX = -6.5 - L;
    const tipY = H + 1 + L * 0.17;
    for (const z of [-3.2, 3.2]) {
      for (const x of [-6.5, 6.5]) B(x, 0, z, x, H, z, 0.9);
      const lv = [0, H * 0.34, H * 0.67, H];
      for (let k = 0; k < 3; k++) {
        B(-6.5, lv[k], z, 6.5, lv[k + 1], z, 0.35);
        B(6.5, lv[k], z, -6.5, lv[k + 1], z, 0.35);
        B(-6.5, lv[k + 1], z, 6.5, lv[k + 1], z, 0.5);
      }
      // water-side boom truss: two tapering chords, posts and zig-zag diagonals
      B(-6.5, H + 1, z, tipX, tipY, z, 0.7);
      B(-6.5, H + 4.2, z, tipX, tipY + 1.2, z, 0.6);
      const nSeg = 12;
      for (let k = 0; k <= nSeg; k++) {
        const t = k / nSeg;
        const x = -6.5 + (tipX + 6.5) * t;
        const yl = H + 1 + (tipY - H - 1) * t;
        const yu = H + 4.2 + (tipY + 1.2 - H - 4.2) * t;
        B(x, yl, z, x, yu, z, 0.3);
        if (k < nSeg) {
          const t2 = (k + 1) / nSeg;
          B(x, k % 2 === 0 ? yl : yu, z, -6.5 + (tipX + 6.5) * t2, k % 2 === 0 ? H + 4.2 + (tipY + 1.2 - H - 4.2) * t2 : H + 1 + (tipY - H - 1) * t2, z, 0.25);
        }
      }
      // back-reach, A-frame mast and stays
      B(6.5, H + 1, z, 22.5, H + 2.5, z, 0.7);
      B(6.5, H + 4.2, z, 22.5, H + 3.2, z, 0.5);
      B(22.5, H + 2.5, z, 22.5, H + 3.2, z, 0.4);
      B(-6.5, H + 3, z, 0, H + 16, z, 0.6);
      B(6.5, H + 3, z, 0, H + 16, z, 0.6);
      B(0, H + 16, z, tipX, tipY + 1.2, z, 0.22);
      B(0, H + 16, z, 22.5, H + 3.2, z, 0.22);
    }
    for (const [x, y] of [[-6.5, H], [6.5, H], [0, H + 16], [tipX, tipY], [-6.5, H * 0.5], [6.5, H * 0.5]] as [number, number][]) B(x, y, -3.2, x, y, 3.2, 0.5);
    B(-3, H + 3, 0, 9, H + 3, 0, 3.6); // machinery house
    cityLights.add(cx, H + 16.8, cz, 1.0, 1.0, 1.0, 0, 0xff2a1a);
    cityLights.add(cx + tipX, tipY + 2.2, cz, 1.0, 1.0, 1.0, 0, 0xff2a1a);
  }
  // built after the crane loop so the crane aviation lights are included
  cityBodies.build(parent, cityBox, cityBodyMat, { color: true, cast: false, receive: false });
  cityLights.build(parent, UNIT_BOX, cityLightMat, { color: true, cast: false, receive: false });
  const craneGeo = new THREE.BufferGeometry();
  craneGeo.setAttribute("position", new THREE.Float32BufferAttribute(cranePos, 3));
  craneGeo.setIndex(craneIdx);
  parent.add(new THREE.Mesh(craneGeo, new THREE.MeshBasicNodeMaterial({ color: 0x1b232e, side: THREE.DoubleSide })));

  // harbor light reflections on the water
  const reflectionMat = new THREE.MeshBasicNodeMaterial({
    map: makeWaterGlintTexture(),
    transparent: true,
    opacity: 0.25,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const glints = [
    [-25, 20, 5.2, 16, Math.PI / 2], [-25, 65, 5.8, 18, Math.PI / 2], [-25, 106, 5.0, 15, Math.PI / 2],
    [-57, 51, 8, 26, 0], [-58, 78, 6, 18, 0.16],
  ];
  for (const [rx, rz, rw, rd, yaw] of glints) {
    const refl = new THREE.Mesh(new THREE.PlaneGeometry(rw, rd).rotateX(-Math.PI / 2), reflectionMat);
    refl.position.set(rx, -1.28, rz);
    refl.rotation.y = yaw;
    parent.add(refl);
  }

  // sodium lamps around the circuit, with soft additive pools on the road
  const lampPoleMat = steel;
  const lampHeadMat = new THREE.MeshStandardNodeMaterial({ color: 0xffe2ae, emissive: 0xffb45c, emissiveIntensity: 4.6, roughness: 0.4 });
  const haloMat = new THREE.MeshBasicNodeMaterial({ map: glowTex, color: 0xffc680, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
  const lampSpecs: [number, -1 | 1][] = [[-36, -1], [-14, -1], [8, -1], [42, -1], [78, -1], [104, -1], [252, -1], [366, 1], [448, -1], [518, 1], [590, -1], [642, 1], [708, 1]];
  const lampPoolMat = new THREE.MeshBasicNodeMaterial({
    map: poolTex,
    transparent: true,
    opacity: 0.40,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
  });
  const lampPoolGeo = new THREE.PlaneGeometry(13.5, 10.5).rotateX(-Math.PI / 2);
  const lampGlowGeo = new THREE.PlaneGeometry(3.4, 3.4);
  let litPointLights = 0;
  for (const [sAt, side] of lampSpecs) {
    const s = courseSampleAt(HARBOR, sAt);
    const lamp = new THREE.Group();
    const lat = side * (s.halfWidth + 2.2);
    lamp.position.set(s.x + s.nx * lat, s.y - 0.06, s.z + s.nz * lat);
    lamp.rotation.y = Math.atan2(s.tx, s.tz) + (side > 0 ? Math.PI : 0);
    parent.add(lamp);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.17, 9.6, 8), lampPoleMat);
    pole.position.y = 4.8;
    pole.castShadow = true;
    lamp.add(pole);
    addBox(lamp, 3.5, 0.12, 0.14, 1.55, 9.48, 0, lampPoleMat);
    addBox(lamp, 1.05, 0.18, 0.42, 3.25, 9.36, 0, lampPoleMat, false);
    addBox(lamp, 0.86, 0.06, 0.32, 3.25, 9.25, 0, lampHeadMat, false);
    const glow = new THREE.Mesh(lampGlowGeo, haloMat);
    glow.position.set(3.25, 9.16, 0);
    lamp.add(glow);
    const pool = new THREE.Mesh(lampPoolGeo, lampPoolMat);
    pool.position.set(3.4, 0.135, 0);
    pool.renderOrder = 2;
    lamp.add(pool);
    if (sAt > -40 && sAt < 110 && litPointLights < 3) {
      const pt = new THREE.PointLight(0xffb166, 38, 36, 1.8);
      pt.position.set(3.1, 8.9, 0);
      lamp.add(pt);
      litPointLights++;
    }
  }

  // Build the instanced quayside freight, container corrugation and warehouse facade batches,
  // plus grouped floodlight pools/glows for the service masts.
  paint.build(parent, UNIT_BOX, paintMat, { color: true, cast: true, receive: true });
  matte.build(parent, UNIT_BOX, matteMat, { color: true, cast: true, receive: true });
  wheels.build(parent, UNIT_WHEEL, matteMat, { color: true, cast: true, receive: true });
  pipes.build(parent, UNIT_PIPE, pipeMat, { color: true, cast: true, receive: true });
  warmBoxes.build(parent, UNIT_BOX, warmLight, { color: false, cast: false, receive: false });
  farPanels.build(parent, UNIT_BOX, farPanelMat, { color: true, cast: false, receive: false });
  farWarm.build(parent, UNIT_BOX, farWarmBoxMat, { color: false, cast: false, receive: false });
  farDim.build(parent, UNIT_BOX, farDimBoxMat, { color: false, cast: false, receive: false });
  for (const wp of workPools) {
    const pool = new THREE.Mesh(workPoolGeo, workPoolMat);
    pool.position.set(wp.x, wp.y, wp.z);
    pool.rotation.y = wp.rot;
    pool.scale.set(wp.sx, 1, wp.sz);
    pool.renderOrder = 2;
    parent.add(pool);
  }
  for (const wg of workGlows) {
    const glow = new THREE.Mesh(workGlowGeo, workGlowMat);
    glow.position.set(wg.x, wg.y, wg.z);
    glow.rotation.y = wg.rot;
    glow.scale.set(2.8, 2.8, 1);
    parent.add(glow);
  }
}

export function buildPortWorld(scene: THREE.Scene, course: Course = HARBOR): void {
  const port = new THREE.Group();
  port.name = "harbor-port";
  buildPort(port, course);
  scene.add(port);
}

export function trackRoadY(sample: TrackSample, lat: number): number {
  return sample.y + 0.035 + 0.04 * Math.max(0, 1 - Math.abs(lat) / sample.halfWidth);
}
