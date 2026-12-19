// Captures 1920x1080 evidence screenshots from the production preview in installed Chrome.
// Command: node tests/harbor-evidence.mjs [output-dir] [--wheels] [--front] (or HARBOR_EVIDENCE_OUT=dir)
// Uses only real keyboard input (no sim/debug mutation) to drive from the grid into the Drift Bend.
import { mkdir } from "node:fs/promises";
import path from "node:path";
import {
  ROOT,
  assert,
  buildApp,
  freePort,
  imageStats,
  launchChrome,
  startPreview,
  stopPreview,
} from "./harbor-harness.mjs";
import { HARBOR, courseSampleAt } from "../src/sim/index.ts";

const outArg = process.argv[2] ?? process.env.HARBOR_EVIDENCE_OUT;
const OUT = path.resolve(ROOT, outArg || "evidence");
let preview;
let browser;
let failed = false;
const held = new Set();

async function setKey(page, code, on) {
  if (on && !held.has(code)) {
    await page.keyboard.down(code);
    held.add(code);
  } else if (!on && held.has(code)) {
    await page.keyboard.up(code);
    held.delete(code);
  }
}
async function releaseAll(page) {
  for (const code of [...held]) await setKey(page, code, false);
}

function wrap(a) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

function control(st) {
  const p = st.player;
  const s = p.s;
  const v = Math.max(0, p.speed);
  const look = 7 + Math.min(v, 26) * 0.5;
  const target = courseSampleAt(HARBOR, s + look);
  let dx = target.x - p.x;
  let dz = target.z - p.z;
  // aim gently inside the bend so the keyboard bang-bang controller has margin
  const latAim = clamp(target.curvature * 55, -3.0, 3.0);
  dx += target.nx * latAim;
  dz += target.nz * latAim;
  const desired = Math.atan2(dx, dz);
  const err = wrap(desired - p.yaw);
  const steer = clamp(err * 2.6, -1, 1);
  let vTarget = 31;
  for (let d = 5; d <= 78; d += 5) {
    const k = Math.abs(courseSampleAt(HARBOR, s + look + d).curvature);
    const vCorner = Math.sqrt(8.8 / Math.max(k, 0.003));
    const lim = Math.sqrt(vCorner * vCorner + 2 * 7.2 * d);
    if (lim < vTarget) vTarget = lim;
  }
  const throttle = v < vTarget + 0.8;
  const brake = v > vTarget + 2.2;
  return { steer, throttle, brake, err, vTarget };
}

async function capture(page, name, stateAt) {
  await releaseAll(page);
  const file = path.join(OUT, name);
  const buf = await page.screenshot({ path: file, type: "png" });
  const stats = await imageStats(page, buf);
  console.log(`SHOT ${name} — phase=${stateAt.phase} s=${stateAt.player.s.toFixed(1)} speed=${stateAt.player.speed.toFixed(1)}m/s ` +
    `mean=${stats.mean.toFixed(1)} std=${stats.std.toFixed(1)} colors=${stats.quantizedColors}`);
  return { file, stats };
}

try {
  await mkdir(OUT, { recursive: true });
  buildApp();
  const port = await freePort();
  preview = await startPreview(port);
  browser = await launchChrome();
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (err) => pageErrors.push(String(err)));
  await page.goto(`${preview.baseUrl}/?verify=1`, { waitUntil: "load", timeout: 30000 });
  const getState = () => page.evaluate(() => window.__HARBOR__?.state() ?? null);
  await page.waitForFunction(() => {
    const s = window.__HARBOR__?.state();
    return Boolean(s && (s.ready || s.error));
  }, null, { timeout: 45000, polling: 50 });
  const grid = await getState();
  assert(grid?.ready && !grid.error, `app not ready: ${JSON.stringify(grid)}`);
  assert(grid.backend === "webgpu", `not WebGPU: ${grid.backend}`);
  await page.waitForTimeout(350);
  await capture(page, "harbor-grid-1920x1080.png", grid);
  // Tight native-pixel crop of the stationary hero car (same framing as evidence/r12 crop) for shape review.
  const cropBuf = await page.screenshot({
    path: path.join(OUT, "harbor-hero-crop-600x480.png"),
    type: "png",
    clip: { x: 540, y: 520, width: 600, height: 480 },
  });
  const cropStats = await imageStats(page, cropBuf);
  assert(cropStats.width === 600 && cropStats.height === 480, `crop size ${cropStats.width}x${cropStats.height}`);
  console.log(`SHOT harbor-hero-crop-600x480.png — clip 540,520 600x480 mean=${cropStats.mean.toFixed(1)} std=${cropStats.std.toFixed(1)} colors=${cropStats.quantizedColors}`);

  // Real keyboard drive from the grid into the first Slingshot bend.
  const start = Date.now();
  let underway = false;
  let bendDone = false;
  let lastLog = 0;
  while (Date.now() - start < 60000) {
    const st = await getState();
    if (!st || st.error) throw new Error(`driving failed: ${JSON.stringify(st)}`);
    if (st.phase === "finished") throw new Error("race finished before bend evidence was captured");
    const s = st.player.s;
    if (Date.now() - lastLog > 1500) {
      lastLog = Date.now();
      console.log(`drive s=${s.toFixed(1)} lat=${st.player.lateral.toFixed(1)} v=${st.player.speed.toFixed(1)} phase=${st.phase}`);
    }
    if (!underway && s > 30 && s < 105 && Math.abs(st.player.lateral) < 2.8) {
      await capture(page, "harbor-underway-1920x1080.png", st);
      underway = true;
      await setKey(page, "ArrowUp", true);
      continue;
    }
    if (s >= 166 && s < 215 && Math.abs(st.player.lateral) < 4.5) {
      await capture(page, "harbor-bend-1920x1080.png", st);
      bendDone = true;
      break;
    }
    const c = control(st);
    if (c.brake) {
      await setKey(page, "ArrowUp", false);
      await setKey(page, "ArrowLeft", false);
      await setKey(page, "ArrowRight", false);
      await setKey(page, "ArrowDown", true);
    } else {
      await setKey(page, "ArrowDown", false);
      await setKey(page, "ArrowUp", c.throttle);
      if (c.steer > 0.16) {
        await setKey(page, "ArrowLeft", true);
        await setKey(page, "ArrowRight", false);
      } else if (c.steer < -0.16) {
        await setKey(page, "ArrowLeft", false);
        await setKey(page, "ArrowRight", true);
      } else {
        await setKey(page, "ArrowLeft", false);
        await setKey(page, "ArrowRight", false);
      }
    }
    await page.waitForTimeout(28);
  }
  await releaseAll(page);
  assert(underway, "did not reach the underway capture window");
  assert(bendDone, "did not reach the Drift Bend capture window with real keyboard driving");
  if (process.argv.includes("--front") || process.argv.includes("--wheels")) {
    await page.bringToFront();
    await page.goto(`${preview.baseUrl}/?verify=1&view=front`, { waitUntil: "load" });
    await page.waitForFunction(() => window.__HARBOR__?.state().ready, null, { timeout: 45000 });
    await page.waitForTimeout(300);
    await capture(page, "harbor-front-1920x1080.png", await getState());
  }
  if (process.argv.includes("--wheels")) {
    for (const [side, key, sign] of [["left", "ArrowLeft", 1], ["right", "ArrowRight", -1]]) {
      await page.bringToFront();
      await page.goto(`${preview.baseUrl}/?verify=1&wheel=${side}`, { waitUntil: "load" });
      await page.waitForFunction(() => window.__HARBOR__?.state().ready, null, { timeout: 45000 });
      // The foot brake doubles as reverse at rest, which lowers the steering limit.
      await setKey(page, "Space", true);
      await setKey(page, "ArrowUp", true);
      await setKey(page, "ArrowUp", false);
      await page.waitForFunction(() => window.__HARBOR__.state().phase === "racing");
      await capture(page, `harbor-${side}-straight-1920x1080.png`, await getState());
      await setKey(page, "Space", true);
      await setKey(page, key, true);
      await page.waitForFunction((s) => (window.__HARBOR__?.state().player.steerAngle ?? 0) * s > 0.54, sign, { polling: 50, timeout: 5000 });
      // Read and capture immediately at lock; no delay window for focus loss.
      const lock = await getState();
      await page.screenshot({ path: path.join(OUT, `harbor-${side}-lock-1920x1080.png`) });
      assert(lock.backend === "webgpu" && lock.player.steerAngle * sign > 0.54, `missing ${side} lock`);
      console.log(`LOCK ${side}: ${lock.player.steerAngle.toFixed(3)} rad`);
      await releaseAll(page);
    }
  }
  assert(pageErrors.length === 0, `page errors: ${pageErrors.join(" | ")}`);
  console.log(`\nHARBOR EVIDENCE PASS — ${path.relative(ROOT, OUT)}/harbor-{grid,underway,bend}-1920x1080.png + harbor-hero-crop-600x480.png`);
} catch (err) {
  failed = true;
  console.error(`\nHARBOR EVIDENCE FAIL: ${err?.message ?? err}`);
} finally {
  try {
    await browser?.close();
  } catch {
    // ignore
  }
  stopPreview(preview);
}
process.exitCode = failed ? 1 : 0;
