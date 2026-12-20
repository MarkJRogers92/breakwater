// Locally generated canvas textures. No external images, fonts or network assets.
import * as THREE from "three/webgpu";

type Ctx = CanvasRenderingContext2D;

function canvas2d(width: number, height: number): { canvas: HTMLCanvasElement; ctx: Ctx } {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas context unavailable");
  return { canvas, ctx };
}

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function finish(canvas: HTMLCanvasElement, opts: { srgb?: boolean; repeat?: [number, number] } = {}): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  if (opts.srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  if (opts.repeat) tex.repeat.set(opts.repeat[0], opts.repeat[1]);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** Curated wet/dry asphalt: speckled aggregate, patched repairs, worn dry lanes and damp sheen. */
export function makeAsphaltTextures(): { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  const W = 512;
  const H = 512;
  const { canvas, ctx } = canvas2d(W, H);
  const { canvas: rCanvas, ctx: rctx } = canvas2d(W, H);
  const color = ctx.createImageData(W, H);
  const rough = rctx.createImageData(W, H);
  const rand = rng(0x0b4ea7);
  const wetness = (x: number, y: number): number => {
    // periodic in u and v so damp patches stay continuous across texture repeats; shoulders hold more water
    const u = (x / W) * Math.PI * 2;
    const v = (y / H) * Math.PI * 2;
    const edge = 0.5 + 0.5 * Math.cos(u);
    const broad = 0.26 * Math.sin(v + 2.1 * Math.sin(u));
    const patch = 0.18 * Math.sin(2 * v - 3 * u + 0.8 * Math.cos(v + u));
    return Math.min(1, Math.max(0, 0.38 + broad + patch + 0.22 * edge * edge));
  };
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const wet = wetness(x, y);
      const grain = (rand() - 0.5) * 28;
      // wet asphalt darkens and loses visible aggregate; dry asphalt keeps its grain
      const base = 53 - wet * 25 + grain * (0.86 - 0.38 * wet);
      color.data[i] = Math.max(0, Math.min(255, base + 2));
      color.data[i + 1] = Math.max(0, Math.min(255, base + 3));
      color.data[i + 2] = Math.max(0, Math.min(255, base + 6 + wet * 4));
      color.data[i + 3] = 255;
      // R23: keep wet asphalt micro-glossy but not mirror-smooth; puddles carry the local sheen
      // (the broad electric-blue highlight came from the cool directional fill on low-roughness road).
      const r = 224 - wet * 112 + (rand() - 0.5) * 35;
      rough.data[i] = rough.data[i + 1] = rough.data[i + 2] = Math.max(112, Math.min(240, r));
      rough.data[i + 3] = 255;
    }
  }
  ctx.putImageData(color, 0, 0);
  rctx.putImageData(rough, 0, 0);

  // aggregate flecks, tar seams and repair patches
  for (let k = 0; k < 1500; k++) {
    const x = rand() * W;
    const y = rand() * H;
    const a = 0.05 + rand() * 0.22;
    ctx.fillStyle = rand() > 0.5 ? `rgba(170,172,176,${a * 0.55})` : `rgba(8,10,12,${a})`;
    const s = 0.6 + rand() * 1.8;
    ctx.fillRect(x, y, s, s);
  }
  ctx.strokeStyle = "rgba(10,11,12,0.55)";
  ctx.lineWidth = 1.4;
  for (let c = 0; c < 5; c++) {
    let x = rand() * W;
    let y = rand() * H;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let s = 0; s < 7; s++) {
      x += (rand() - 0.5) * 42;
      y += 14 + rand() * 28;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  // worn tyre bands and a ghost of lane paint
  const band = ctx.createLinearGradient(0, 0, W, 0);
  band.addColorStop(0.0, "rgba(8,10,13,0.28)");
  band.addColorStop(0.16, "rgba(8,10,13,0.0)");
  band.addColorStop(0.34, "rgba(154,150,140,0.08)");
  band.addColorStop(0.5, "rgba(8,10,13,0.16)");
  band.addColorStop(0.66, "rgba(154,150,140,0.08)");
  band.addColorStop(0.84, "rgba(8,10,13,0.0)");
  band.addColorStop(1.0, "rgba(8,10,13,0.28)");
  ctx.fillStyle = band;
  ctx.fillRect(0, 0, W, H);

  return {
    map: finish(canvas, { srgb: true, repeat: [1, 1] }),
    roughnessMap: finish(rCanvas, { repeat: [1, 1] }),
  };
}

/** Multiplicative steel atlas: long corrugated wall, then a pair of end doors. */
export function makeContainerTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = canvas2d(1536, 512);
  const rand = rng(0x5ea1);
  const paint = ctx.createLinearGradient(0, 0, 0, 512);
  paint.addColorStop(0, "#737373");
  paint.addColorStop(0.07, "#ffffff");
  paint.addColorStop(0.7, "#e6e4e2");
  paint.addColorStop(1, "#96928b");
  ctx.fillStyle = paint;
  ctx.fillRect(0, 0, 1536, 512);
  for (let x = 24; x < 1000; x += 38) {
    ctx.fillStyle = "#0000004d";
    ctx.fillRect(x, 23, 17, 464);
    ctx.fillStyle = "#00000040";
    ctx.fillRect(x, 23, 4, 464);
    ctx.fillStyle = "#ffffffbb";
    ctx.fillRect(x + 17, 23, 5, 464);
  }
  for (const x of [1040, 1280]) {
    ctx.fillStyle = "#000000a0";
    ctx.fillRect(x, 13, 6, 486);
    for (let y = 42; y < 460; y += 82) {
      ctx.fillStyle = "#00000042";
      ctx.fillRect(x + 9, y, 225, 38);
      ctx.fillStyle = "#ffffff99";
      ctx.fillRect(x + 9, y + 38, 225, 5);
    }
    for (const bar of [x + 43, x + 184]) {
      ctx.fillStyle = "#000000b0";
      ctx.fillRect(bar - 4, 14, 20, 484);
      ctx.fillStyle = "#fffcf5";
      ctx.fillRect(bar, 16, 9, 480);
      for (const y of [42, 247, 391, 452]) {
        ctx.fillStyle = "#494949";
        ctx.fillRect(bar - 7, y, 24, 15);
      }
    }
  }
  ctx.fillStyle = "#232327";
  ctx.fillRect(1328, 72, 132, 54);
  ctx.fillRect(55, 40, 132, 45);
  ctx.font = "bold 19px monospace";
  ctx.fillStyle = "#fff";
  ctx.fillText("BWRU  420", 1341, 96);
  ctx.fillText("22G1", 1341, 117);
  ctx.fillText("MAX 30.4T", 67, 70);
  for (let k = 0; k < 2400; k++) {
    const x = rand() * 1536, y = rand() < 0.5 ? rand() * 25 : 482 - rand() * 34;
    ctx.fillStyle = `rgba(68,36,16,${rand() * 0.32})`;
    ctx.fillRect(x, y, 1 + rand() * 5, 2 + rand() ** 4 * 105);
  }
  return finish(canvas, { srgb: true });
}

/** U climbs the inner barrier to 0.5, crosses its cap, then drops down the service side. */
export function makeBarrierTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = canvas2d(256, 1024);
  const rand = rng(0x6ba4);
  const stone = ctx.createLinearGradient(0, 0, 256, 0);
  stone.addColorStop(0, "#373434");
  stone.addColorStop(0.33, "#817c73");
  stone.addColorStop(0.5, "#a5a098");
  stone.addColorStop(0.51, "#bbb8b0");
  stone.addColorStop(1, "#595456");
  ctx.fillStyle = stone;
  ctx.fillRect(0, 0, 256, 1024);
  ctx.fillStyle = "#252830";
  ctx.fillRect(92, 0, 32, 1024);
  for (let y = 0; y < 1024; y += 256) {
    ctx.fillStyle = "#df912d";
    ctx.fillRect(96, y, 26, 126);
    ctx.fillStyle = "#f7d9a8";
    ctx.fillRect(96, y + 130, 26, 9);
    ctx.fillStyle = "#211e1f";
    ctx.fillRect(0, y, 256, 4);
    ctx.fillStyle = "#ffffff38";
    ctx.fillRect(0, y + 4, 256, 3);
    for (const at of [y + 19, y + 240]) {
      ctx.fillStyle = "#342e2d";
      ctx.fillRect(65, at, 6, 6);
    }
  }
  for (let i = 0; i < 9000; i++) {
    ctx.fillStyle = rand() < 0.4 ? "#efe9d61a" : "#19181c30";
    ctx.fillRect(rand() * 256, rand() * 1024, 1 + rand() * 3, 1 + rand() ** 4 * 16);
  }
  return finish(canvas, { srgb: true });
}

export function makeConcreteTexture(): THREE.CanvasTexture {
  const W = 256;
  const H = 256;
  const { canvas, ctx } = canvas2d(W, H);
  const rand = rng(0xc0c0c7e);
  ctx.fillStyle = "#8a8882";
  ctx.fillRect(0, 0, W, H);
  for (let k = 0; k < 5200; k++) {
    const v = 70 + Math.floor(rand() * 110);
    ctx.fillStyle = `rgba(${v},${v - 2},${v - 5},${0.05 + rand() * 0.14})`;
    ctx.fillRect(rand() * W, rand() * H, 1 + rand() * 3, 1 + rand() * 3);
  }
  ctx.strokeStyle = "rgba(30,30,30,0.35)";
  ctx.lineWidth = 2;
  for (let x = 0; x <= W; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
  for (let y = 0; y <= H; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }
  for (let k = 0; k < 9; k++) {
    const g = ctx.createRadialGradient(rand() * W, rand() * H, 2, rand() * W, rand() * H, 20 + rand() * 40);
    g.addColorStop(0, "rgba(20,24,24,0.16)");
    g.addColorStop(1, "rgba(20,24,24,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  return finish(canvas, { srgb: true });
}

export function makeWaterNormalTexture(): THREE.CanvasTexture {
  const S = 256;
  const { canvas, ctx } = canvas2d(S, S);
  const height = new Float32Array(S * S);
  const pixels = ctx.createImageData(S, S);
  // Integer wave counts on both axes keep the tile and its derivatives continuous.
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = (x / S) * Math.PI * 2;
      const v = (y / S) * Math.PI * 2;
      height[y * S + x] =
        Math.sin(2 * u + 13 * v + 1.3 * Math.sin(3 * u - 2 * v)) +
        0.54 * Math.sin(-4 * u + 19 * v + Math.sin(2 * u + 3 * v)) +
        0.22 * Math.sin(7 * u + 27 * v);
    }
  }
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const nx = height[y * S + (x + S - 1) % S] - height[y * S + (x + 1) % S];
      // Texture V runs opposite canvas rows.
      const ny = height[((y + 1) % S) * S + x] - height[((y + S - 1) % S) * S + x];
      const invLength = 1 / Math.hypot(nx, ny, 1);
      const i = (y * S + x) * 4;
      pixels.data[i] = 127.5 * (1 + nx * invLength);
      pixels.data[i + 1] = 127.5 * (1 + ny * invLength);
      pixels.data[i + 2] = 127.5 * (1 + invLength);
      pixels.data[i + 3] = 255;
    }
  }
  ctx.putImageData(pixels, 0, 0);
  return finish(canvas, { repeat: [24, 24] });
}

/** Stacked, feathered ribbons instead of a single flat patch of lamplight. */
export function makeWaterGlintTexture(): THREE.CanvasTexture {
  const W = 128;
  const H = 256;
  const { canvas, ctx } = canvas2d(W, H);
  const rand = rng(0x5ea);
  for (let row = 0; row < 34; row++) {
    const t = (row + rand()) / 34;
    const fade = Math.sin(Math.PI * t);
    const cy = t * H;
    const cx = W * (0.5 + (rand() - 0.5) * 0.24);
    const rx = W * (0.12 + rand() * 0.27) * (0.45 + 0.55 * fade);
    const ry = 1.4 + rand() * 5;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(rx, ry);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, `rgba(255,191,132,${fade * (0.17 + rand() * 0.48)})`);
    g.addColorStop(1, "rgba(255,154,97,0)");
    ctx.fillStyle = g;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }
  const tex = finish(canvas, { srgb: true });
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/** Dusk panorama in Three's equirectUV convention, with two flat cloud decks. */
export function makeSkyTexture(sunDirection: THREE.Vector3): THREE.CanvasTexture {
  // Stay below the width cutoff that doubles the PMREM cube faces to 512.
  const W = 1536;
  const H = 768;
  const { canvas, ctx } = canvas2d(W, H);
  const image = ctx.createImageData(W, H);
  const data = image.data;
  const random = rng(0xc10d);
  const lattice = Float32Array.from({ length: 256 * 256 }, () => random());
  const dither = rng(0x5ab1e);
  const smooth = (lo: number, hi: number, v: number): number => {
    const t = Math.max(0, Math.min(1, (v - lo) / (hi - lo)));
    return t * t * (3 - 2 * t);
  };
  const noise = (x: number, z: number): number => {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const fx = x - ix;
    const fz = z - iz;
    const tx = fx * fx * (3 - 2 * fx);
    const tz = fz * fz * (3 - 2 * fz);
    const a = (iz & 255) << 8;
    const b = ((iz + 1) & 255) << 8;
    const l = ix & 255;
    const r = (ix + 1) & 255;
    const top = lattice[a + l] + (lattice[a + r] - lattice[a + l]) * tx;
    const bottom = lattice[b + l] + (lattice[b + r] - lattice[b + l]) * tx;
    return top + (bottom - top) * tz - 0.5;
  };

  const sunAzimuth = Math.atan2(sunDirection.z, sunDirection.x);
  const sunElevation = Math.PI / 40;
  const sunSin = Math.sin(sunElevation);
  const sunCos = Math.cos(sunElevation);
  const diskInner = 1 - Math.cos(0.004);
  const diskOuter = 1 - Math.cos(0.007);
  const facing = new Float32Array(W);
  const cloudU = new Float32Array(W);
  const cloudV = new Float32Array(W);
  for (let x = 0; x < W; x++) {
    const azimuth = ((x + 0.5) / W - 0.5) * 2 * Math.PI;
    const dx = Math.cos(azimuth);
    const dz = Math.sin(azimuth);
    facing[x] = Math.cos(azimuth - sunAzimuth);
    cloudU[x] = 0.8 * dx + 0.6 * dz;
    cloudV[x] = -0.6 * dx + 0.8 * dz;
  }
  // High, streaky altostratus first; broken, thicker stratocumulus in front.
  const decks = [
    // R19: fewer but defined clouds (R17 blotchy, R18 a flat wash) — higher threshold opens clear gaps
    { sx: 0.82, sz: 2.2, u: 37.2, v: 11.8, lo: 0.025, hi: 0.105, fade: 0.63, end: 1.27, threshold: 0.52, opacity: 0.58 },
    { sx: 2.7, sz: 3.6, u: 83.4, v: 65.1, lo: 0.035, hi: 0.14, fade: 0.36, end: 0.79, threshold: 0.55, opacity: 0.74 },
  ];
  for (let y = 0; y < H; y++) {
    const elevation = (0.5 - (y + 0.5) / H) * Math.PI;
    const sin = Math.sin(elevation);
    const cos = Math.cos(elevation);
    const aboveGround = smooth(-0.29, 0, elevation);
    const violet = aboveGround * (1 - smooth(0.11, 1.2, elevation));
    const horizon = aboveGround * (1 - smooth(0.015, 0.39, elevation));
    const glowLow = aboveGround * (1 - smooth(0, 0.22, elevation));
    const haze = 0.26 * (1 - smooth(0, 0.054, Math.abs(elevation)));
    const poleFade = 1 - smooth(1.28, 1.52, Math.abs(elevation));
    const zenithBlue = 10 * smooth(0.19, 1.35, elevation);
    const radius = cos / Math.max(sin, 0.02);
    const rowDecks = decks.flatMap((deck) => {
      const band = smooth(deck.lo, deck.hi, elevation) * (1 - smooth(deck.fade, deck.end, elevation));
      if (band === 0) return [];
      // The projected pixel footprint grows as 1/sin²(elevation). Drop unresolved detail.
      const footprint = Math.PI * deck.sz / (H * sin * sin);
      const resolved = (scale: number): number => 1 - smooth(0.32, 1.15, footprint * scale);
      const alpha = deck.opacity * band * resolved(1);
      if (alpha === 0) return [];
      return [{
        u: deck.u, v: deck.v, sx: deck.sx * radius, sz: deck.sz * radius,
        threshold: deck.threshold, alpha,
        // R20: fine octaves −25 % (less curly marbling)
        w2: 0.19 * resolved(2), w4: 0.1 * resolved(4), w8: 0.05 * resolved(8),
      }];
    });
    const cloudWarmth = 1 - smooth(0.25, 1.02, elevation);

    for (let x = 0; x < W; x++) {
      const az = facing[x];
      const half = 0.5 + 0.5 * az;
      const warm = half * half;
      // R18: warmer, brighter low horizon all round so dusk survives with the sun off-camera
      // R19: low salmon-orange glow band (stronger toward the sun) and a warm haze target
      let r = 8 + 39 * violet + (128 + 92 * warm) * horizon + (68 + 28 * warm) * glowLow;
      let g = 14 + 46 * violet + (71 + 50 * warm) * horizon + (24 + 22 * warm) * glowLow;
      let b = 22 + zenithBlue + 83 * violet + (49 - 30 * warm) * horizon - (43 + 14 * warm) * glowLow;
      r += (206 - r) * haze;
      g += (146 - g) * haze;
      b += (132 - b) * haze;

      const angular = Math.max(0, 1 - (cos * sunCos * az + sin * sunSin));
      const forward = 1 / (1 + 58 * angular);
      const halo = 1 / (1 + 520 * angular);
      const glow = 0.54 * forward * forward + 0.34 * halo * halo;
      r += (255 - r) * glow;
      g += (204 - g) * glow;
      b += (148 - b) * glow;
      const disk = 1 - smooth(diskInner, diskOuter, angular);
      r += (255 - r) * disk;
      g += (246 - g) * disk;
      b += (221 - b) * disk;

      for (const deck of rowDecks) {
        const u = cloudU[x] * deck.sx + deck.u;
        const v = cloudV[x] * deck.sz + deck.v;
        let density = 0.5 + 0.55 * noise(u, v);
        if (deck.w2 > 0) density += deck.w2 * noise(u * 2 + 13, v * 2 - 7);
        if (deck.w4 > 0) density += deck.w4 * noise(u * 4 - 9, v * 4 + 17);
        if (deck.w8 > 0) density += deck.w8 * noise(u * 8 + 21, v * 8 + 5);
        // R19: defined cloud forms: narrow edge ramp, lit rim (silver lining, warmer toward the sun and
        // low sky) and a muted violet core, with the deck opacity capping overall contrast
        // R20: wider edge ramp and ~45 % weaker rims, biased to low/sun-side cloud, so whole loops are no
        // longer traced in bright outlines (R19 review: lava-lamp marbling in the upper sky)
        const edge = smooth(deck.threshold - 0.065, deck.threshold + 0.18, density);
        const cover = deck.alpha * edge;
        const body = smooth(deck.threshold + 0.06, deck.threshold + 0.26, density);
        const rim = edge * (1 - body) * smooth(0.02, 0.25, noise(u, v) - noise(u, v + 0.27));
        const shade = 1 - body;
        const rimLit = (0.35 + 0.65 * warm) * (0.25 + 0.75 * cloudWarmth);
        r += (65 + 46 * shade + 116 * rimLit * rim - r) * cover;
        g += (61 + 19 * shade + 60 * rimLit * rim - g) * cover;
        b += (95 + 11 * shade + 18 * rimLit * rim - b) * cover;
      }

      const grain = (dither() - 0.5) * 1.8 * poleFade;
      const i = (y * W + x) * 4;
      data[i] = r + grain;
      data[i + 1] = g + grain;
      data[i + 2] = b + grain;
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);

  const tex = finish(canvas, { srgb: true });
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.anisotropy = 1;
  return tex;
}

export function makeShadowBlobTexture(width: number, length: number, trackX: number, frontZ: number, rearZ: number): THREE.CanvasTexture {
  const W = 128;
  const H = 256;
  const { canvas, ctx } = canvas2d(W, H);
  const stamp = (x: number, z: number, rx: number, rz: number, opacity: number, hold = 0.42, mid = 0.68): void => {
    ctx.save();
    ctx.translate(W * (0.5 + x / width), H * (0.5 + z / length));
    ctx.scale(W * rx / width, H * rz / length);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, `rgba(0,0,0,${opacity})`);
    g.addColorStop(hold, `rgba(0,0,0,${opacity * mid})`);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  };
  // Darker, tighter contact patches so the tyres visibly meet the road under dusk light.
  // R19: narrower halo + darker body core, plateau strips just outside each sill (the part the chase
  // camera sees), and per tyre a soft skirt plus a tight near-opaque contact patch
  stamp(0, -0.08, 1.3, 2.45, 0.8);
  stamp(0, -0.06, 1.0, 2.15, 0.8, 0.6, 0.9);
  for (const s of [-1, 1]) stamp(s * 0.93, -0.04, 0.26, 1.95, 0.6, 0.45, 0.8);
  for (const x of [-trackX, trackX]) {
    for (const z of [frontZ, rearZ]) {
      stamp(x, z, 0.42, 0.62, 0.7, 0.4, 0.62);
      stamp(x, z, 0.25, 0.36, 1, 0.65, 0.93);
    }
  }
  const tex = finish(canvas);
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/** Broken streaks of tail light on the same graded surface as the tyre contact shadow. */
export function makeTailSpillTexture(width: number, length: number): THREE.CanvasTexture {
  const { canvas, ctx } = canvas2d(256, 768);
  const rand = rng(0x1a4d);
  for (const side of [-1, 1]) {
    for (let row = 0; row < 200; row++) {
      const z = length / 2 - row * length / canvas.height;
      // Start under the bumper, peak just behind the tips and feather into the lane.
      const t = Math.max(0, z - 2.19);
      const fade = THREE.MathUtils.smoothstep(z, 1.8, 2.19) * (1 - THREE.MathUtils.smoothstep(t, 0, 1.56));
      const x = canvas.width * (0.5 + (side * 0.49 + (rand() - 0.5) * 0.18) / width);
      const r = 14 + rand() * 17 + 12 * t;
      const g = ctx.createLinearGradient(x - r, 0, x + r, 0);
      g.addColorStop(0, "#ff180000");
      g.addColorStop(0.5, "#ff240e");
      g.addColorStop(1, "#ff180000");
      ctx.globalAlpha = fade * (0.28 + 0.64 * rand() ** 2);
      ctx.fillStyle = g;
      ctx.fillRect(x - r, row, 2 * r, 1);
    }
  }
  const tex = finish(canvas, { srgb: true });
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

export function makePlateTexture(number: string): THREE.CanvasTexture {
  const { canvas, ctx } = canvas2d(384, 112);
  ctx.fillStyle = "#11151d";
  ctx.fillRect(0, 0, 384, 112);
  ctx.strokeStyle = "#848381";
  ctx.lineWidth = 4;
  ctx.strokeRect(6, 6, 372, 100);
  ctx.fillStyle = "#efb750";
  ctx.fillRect(14, 14, 28, 84);
  ctx.font = "bold 84px sans-serif";
  ctx.textAlign = "center";
  ctx.fillStyle = "#f6eddb";
  ctx.fillText(`BW ${number}`, 204, 86);
  return finish(canvas, { srgb: true });
}

/** Shared embossing and machining, baked once rather than adding geometry to each wheel. */
export function makeWheelFaceTexture(rotor: boolean): THREE.CanvasTexture {
  const { canvas, ctx } = canvas2d(512, 512);
  ctx.translate(256, 256);
  ctx.fillStyle = "#dedede";
  ctx.fillRect(-256, -256, 512, 512);
  for (const r of rotor ? [120, 128, 181, 229, 248] : [189, 197, 238, 246]) {
    ctx.strokeStyle = "#797979";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  const count = rotor ? 24 : 80;
  for (let i = 0; i < count; i++) {
    ctx.rotate(Math.PI * 2 / count);
    if (rotor) {
      ctx.fillStyle = "#323234";
      for (const r of [156, 201, 224]) {
        ctx.beginPath();
        ctx.arc((r - 190) * 0.45, r, 6, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.fillStyle = "#a2a2a2";
      ctx.fillRect(0, 243, 5, 14);
      if (i % 40 === 0) {
        ctx.textAlign = "center";
        ctx.font = "bold 21px sans-serif";
        ctx.fillStyle = "#777777";
        ctx.fillText("B W   /   R", 0, -207);
      }
    }
  }
  return finish(canvas, { srgb: true });
}

/** Tyre rubber wrapped around the wheel: lateral tread blocks, circumferential grooves and dusty shoulders. */
export function makeTyreTexture(): THREE.CanvasTexture {
  const W = 256;
  const H = 128;
  const { canvas, ctx } = canvas2d(W, H);
  ctx.fillStyle = "#181a1d";
  ctx.fillRect(0, 0, W, H);
  const rand = rng(0x51a7);
  // lateral tread blocks across the running surface (v 0.12..0.88)
  for (let i = 0; i < 24; i++) {
    const x = (i / 24) * W;
    const w = W / 48;
    ctx.fillStyle = i % 2 === 0 ? "rgba(8,9,11,0.9)" : "rgba(36,38,42,0.55)";
    ctx.fillRect(x, H * 0.12, w, H * 0.76);
  }
  // two circumferential grooves
  ctx.fillStyle = "rgba(5,6,8,0.85)";
  ctx.fillRect(0, H * 0.42, W, H * 0.035);
  ctx.fillRect(0, H * 0.55, W, H * 0.035);
  // scuffed shoulders
  for (let i = 0; i < 90; i++) {
    ctx.fillStyle = `rgba(70,72,76,${0.03 + rand() * 0.06})`;
    ctx.fillRect(rand() * W, rand() < 0.5 ? H * 0.02 : H * 0.92, 4 + rand() * 10, H * 0.05);
  }
  const tex = finish(canvas, { srgb: true, repeat: [1, 1] });
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

export function makeLightPoolTexture(): THREE.CanvasTexture {
  const S = 128;
  const { canvas, ctx } = canvas2d(S, S);
  const g = ctx.createRadialGradient(S / 2, S / 2, 1, S / 2, S / 2, S / 2);
  g.addColorStop(0, "rgba(255,214,150,0.8)");
  g.addColorStop(0.35, "rgba(255,178,104,0.34)");
  g.addColorStop(0.75, "rgba(255,140,80,0.08)");
  g.addColorStop(1, "rgba(255,120,60,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  const tex = finish(canvas, { srgb: true });
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/** Soft irregular puddle decal (RGBA): no hard edge, so it reads as a wet film rather than a disc. */
export function makePuddleTexture(): THREE.CanvasTexture {
  const W = 256;
  const H = 128;
  const { canvas, ctx } = canvas2d(W, H);
  ctx.clearRect(0, 0, W, H);
  const rand = rng(0x9d1e);
  ctx.save();
  ctx.translate(W / 2, H / 2);
  for (let k = 0; k < 11; k++) {
    const cx = (rand() - 0.5) * 120;
    const cy = (rand() - 0.5) * 36;
    const rx = 32 + rand() * 46;
    const ry = 13 + rand() * 20;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((rand() - 0.5) * 0.35);
    ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, 1, 0, 0, rx);
    g.addColorStop(0, "rgba(34,58,72,0.52)");
    g.addColorStop(0.55, "rgba(26,46,58,0.38)");
    g.addColorStop(0.85, "rgba(22,38,48,0.12)");
    g.addColorStop(1, "rgba(22,38,48,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  // R24: narrow broken warm/cool glints, clipped to the puddle alpha (source-atop); they catch the
  // warm dock lamps as glints instead of a single broad cool pool.
  ctx.globalCompositeOperation = "source-atop";
  for (let k = 0; k < 15; k++) {
    const y = -30 + (k / 14) * 60 + (rand() - 0.5) * 5;
    const x0 = -86 + rand() * 74;
    const x1 = x0 + 10 + rand() * 42;
    const warm = rand() < 0.78;
    ctx.strokeStyle = warm
      ? `rgba(255,${182 + Math.floor(rand() * 36)},${116 + Math.floor(rand() * 40)},${0.14 + rand() * 0.2})`
      : `rgba(196,216,236,${0.07 + rand() * 0.12})`;
    ctx.lineWidth = 0.8 + rand() * 1.1;
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.quadraticCurveTo((x0 + x1) / 2, y + (rand() - 0.5) * 2.4, x1, y + (rand() - 0.5) * 1.4);
    ctx.stroke();
  }
  ctx.globalCompositeOperation = "source-over";
  ctx.restore();
  const tex = finish(canvas, { srgb: true });
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

export function makeCheckerTexture(cols = 16, rows = 2): THREE.CanvasTexture {
  const cw = 32;
  const ch = 32;
  const { canvas, ctx } = canvas2d(cols * cw, rows * ch);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? "#ece7da" : "#12151a";
      ctx.fillRect(x * cw, y * ch, cw, ch);
    }
  }
  const tex = finish(canvas, { srgb: true });
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

export function makeGridSlotTexture(): THREE.CanvasTexture {
  const W = 128;
  const H = 256;
  const { canvas, ctx } = canvas2d(W, H);
  ctx.clearRect(0, 0, W, H);
  ctx.strokeStyle = "rgba(234,229,215,0.86)";
  ctx.lineWidth = 10;
  ctx.lineCap = "square";
  // two front-corner brackets; local texture top is the forward side
  ctx.beginPath();
  ctx.moveTo(10, 0);
  ctx.lineTo(10, 52);
  ctx.lineTo(40, 52);
  ctx.moveTo(W - 10, 0);
  ctx.lineTo(W - 10, 52);
  ctx.lineTo(W - 40, 52);
  ctx.stroke();
  const tex = finish(canvas, { srgb: true });
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

export function makeNumberTexture(num: string, bg: string, fg: string): THREE.CanvasTexture {
  const S = 128;
  const { canvas, ctx } = canvas2d(S, S);
  ctx.clearRect(0, 0, S, S);
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.arc(S / 2, S / 2, S * 0.47, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = fg;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = fg;
  ctx.font = `900 ${num.length > 1 ? 62 : 74}px "Arial Narrow", "Helvetica Neue", Arial, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(num, S / 2, S / 2 + 4);
  const tex = finish(canvas, { srgb: true });
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function chevrons(ctx: Ctx, x: number, y: number, count: number, size: number, direction: number, color: string): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(8, size * 0.24);
  ctx.lineJoin = "miter";
  ctx.lineCap = "square";
  for (let i = 0; i < count; i++) {
    const cx = x + direction * i * size * 1.25;
    ctx.beginPath();
    ctx.moveTo(cx - direction * size * 0.28, y - size);
    ctx.lineTo(cx + direction * size * 0.38, y);
    ctx.lineTo(cx - direction * size * 0.28, y + size);
    ctx.stroke();
  }
}

export interface SignSpec {
  kicker: string;
  title: string;
  subtitle?: string;
  bg: string;
  fg: string;
  accent: string;
  /** -1 draws chevrons pointing toward the viewer's left, +1 to the right. */
  arrow?: number;
  checker?: boolean;
  width?: number;
  height?: number;
}

export function makeSignTexture(spec: SignSpec): THREE.CanvasTexture {
  const W = spec.width ?? 1024;
  const H = spec.height ?? 256;
  const { canvas, ctx } = canvas2d(W, H);
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, spec.bg);
  bg.addColorStop(1, "#070b11");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  if (spec.checker) {
    const c = 24;
    for (let y = 0; y < 2; y++) {
      for (let x = 0; x < 4; x++) {
        ctx.fillStyle = (x + y) % 2 === 0 ? spec.fg : "#12161c";
        ctx.fillRect(14 + x * c, 14 + y * c, c, c);
        ctx.fillRect(W - 14 - (x + 1) * c, 14 + y * c, c, c);
      }
    }
  }
  ctx.strokeStyle = spec.accent;
  ctx.lineWidth = 7;
  ctx.strokeRect(10, 10, W - 20, H - 20);
  ctx.fillStyle = spec.accent;
  ctx.fillRect(38, 40, 12, H - 80);

  const textX = 76;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = spec.accent;
  ctx.font = '700 34px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText(spec.kicker.toUpperCase(), textX, 76);

  const arrowPad = spec.arrow !== undefined ? 310 : 250;
  const titleBase = spec.subtitle ? 104 : 122;
  const titleSize = titleBase * (spec.title.length > 11 ? 0.8 : 1);
  ctx.fillStyle = spec.fg;
  ctx.font = `900 ${titleSize}px "Arial Narrow", "Helvetica Neue", Arial, sans-serif`;
  ctx.fillText(spec.title.toUpperCase(), textX - 4, spec.subtitle ? 176 : 190, W - textX - arrowPad);

  if (spec.subtitle) {
    ctx.fillStyle = "rgba(236,231,219,0.82)";
    ctx.font = '700 34px "Helvetica Neue", Arial, sans-serif';
    ctx.fillText(spec.subtitle.toUpperCase(), textX, 224, W - textX - arrowPad);
  }
  if (spec.arrow !== undefined) {
    chevrons(ctx, W - 150, H / 2, 3, 42, spec.arrow, spec.accent);
  }
  const tex = finish(canvas, { srgb: true });
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

export function makeWarehouseSignTexture(name: string, color: string): THREE.CanvasTexture {
  const W = 512;
  const H = 128;
  const { canvas, ctx } = canvas2d(W, H);
  ctx.fillStyle = "#10161c";
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = color;
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, W - 16, H - 16);
  ctx.fillStyle = color;
  ctx.font = '900 74px "Arial Narrow", "Helvetica Neue", Arial, sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(name.toUpperCase(), W / 2, H / 2 + 4);
  const tex = finish(canvas, { srgb: true });
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/** Road-painted Slingshot chevrons; points toward the viewer's left (canvas -x), the bend direction. */
export function makeRoadChevronTexture(): THREE.CanvasTexture {
  const W = 256;
  const H = 512;
  const { canvas, ctx } = canvas2d(W, H);
  ctx.clearRect(0, 0, W, H);
  for (let k = 0; k < 3; k++) {
    const y = 110 + k * 140;
    ctx.strokeStyle = k === 0 ? "rgba(255,196,92,0.92)" : "rgba(238,232,218,0.86)";
    ctx.lineWidth = 30;
    ctx.lineJoin = "miter";
    ctx.lineCap = "square";
    ctx.beginPath();
    ctx.moveTo(166, y - 42);
    ctx.lineTo(92, y);
    ctx.lineTo(166, y + 42);
    ctx.stroke();
  }
  const tex = finish(canvas, { srgb: true });
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Dusk sky reflected in a raked rear window: darker zenith, a warm horizon band and a faint
 * gantry silhouette. Applied additively to a conforming glass overlay, alpha encodes strength.
 */
export function makeGlassReflectionTexture(): THREE.CanvasTexture {
  const W = 128;
  const H = 128;
  const { canvas, ctx } = canvas2d(W, H);
  // Top of the canvas maps to the roof edge.
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, "rgba(36,60,92,0.58)");
  g.addColorStop(0.34, "rgba(72,94,126,0.5)");
  g.addColorStop(0.56, "rgba(196,142,116,0.6)");
  g.addColorStop(0.72, "rgba(242,188,138,0.68)");
  g.addColorStop(0.86, "rgba(120,92,86,0.45)");
  g.addColorStop(1, "rgba(26,32,44,0.4)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // R24: glass rim highlight + a crisp diagonal specular glint; soft enough not to be a seam.
  const edge = ctx.createLinearGradient(0, 0, 0, H * 0.14);
  edge.addColorStop(0, "rgba(178,206,240,0.56)");
  edge.addColorStop(0.45, "rgba(150,180,216,0.18)");
  edge.addColorStop(1, "rgba(150,180,216,0)");
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, W, H * 0.14);
  const streak = ctx.createLinearGradient(0, H * 0.04, W * 0.95, H * 0.88);
  streak.addColorStop(0, "rgba(190,218,255,0)");
  streak.addColorStop(0.4, "rgba(190,218,255,0.015)");
  streak.addColorStop(0.465, "rgba(205,228,255,0.2)");
  streak.addColorStop(0.505, "rgba(248,244,234,0.32)");
  streak.addColorStop(0.55, "rgba(190,218,255,0.04)");
  streak.addColorStop(1, "rgba(190,218,255,0)");
  ctx.fillStyle = streak;
  ctx.fillRect(0, 0, W, H);
  const warmth = ctx.createLinearGradient(0, H * 0.22, W, H * 0.62);
  warmth.addColorStop(0, "rgba(255,224,190,0)");
  warmth.addColorStop(0.55, "rgba(255,224,190,0.12)");
  warmth.addColorStop(0.7, "rgba(255,224,190,0)");
  warmth.addColorStop(1, "rgba(255,224,190,0)");
  ctx.fillStyle = warmth;
  ctx.fillRect(0, 0, W, H);
  // Thin heated-screen traces break up the uninterrupted sky band.
  ctx.fillStyle = "rgba(31,26,32,0.45)";
  for (let y = 15; y < 120; y += 10) ctx.fillRect(5, y, W - 10, 0.8);
  const tex = finish(canvas, { srgb: true });
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/** Soft vertical light shaft used to hint at lamp cones without a volumetric pass. */
export function makeGlowTexture(): THREE.CanvasTexture {
  const S = 128;
  const { canvas, ctx } = canvas2d(S, S);
  const g = ctx.createRadialGradient(S / 2, S / 2, 1, S / 2, S / 2, S / 2);
  g.addColorStop(0, "rgba(255,226,176,0.95)");
  g.addColorStop(0.25, "rgba(255,180,110,0.45)");
  g.addColorStop(0.65, "rgba(255,130,75,0.1)");
  g.addColorStop(1, "rgba(255,110,60,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  const tex = finish(canvas, { srgb: true });
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}
