// Acceptance smoke check for the first playable Harbor slice.
// Command: node tests/harbor-smoke.mjs
// Builds the production app, serves it with `vite preview`, drives it with real key presses in
// installed Chrome, and requires the active Three.js backend to be WebGPUBackend (not WebGL).
import { assert, buildApp, freePort, imageStats, launchChrome, startPreview, stopPreview } from "./harbor-harness.mjs";
import { HARBOR } from "../src/sim/index.ts";

let preview;
let browser;
let failed = false;
const stepNames = [];

function pass(name, detail = "") {
  stepNames.push(`PASS ${name}${detail ? ` — ${detail}` : ""}`);
  console.log(stepNames[stepNames.length - 1]);
}

async function state(page) {
  return page.evaluate(() => window.__HARBOR__?.state() ?? null);
}

async function waitState(page, predicate, label, timeout = 15000) {
  try {
    await page.waitForFunction(predicate, null, { timeout, polling: 50 });
  } catch {
    const current = await state(page).catch(() => null);
    throw new Error(`timed out waiting for ${label}; state=${JSON.stringify(current)}`);
  }
  return state(page);
}

async function waitFor(page, predicate, label, timeout = 8000) {
  const deadline = Date.now() + timeout;
  let current = null;
  while (Date.now() < deadline) {
    current = await state(page);
    if (current && predicate(current)) return current;
    await wait(40);
  }
  throw new Error(`timed out waiting for ${label}; state=${JSON.stringify(current)}`);
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const arcGap = (a, b) => {
  const d = (((a - b) % HARBOR.length) + HARBOR.length) % HARBOR.length;
  return Math.min(d, HARBOR.length - d);
};

try {
  buildApp();
  const port = await freePort();
  preview = await startPreview(port);
  browser = await launchChrome();
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  page.on("pageerror", (err) => pageErrors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });

  await page.goto(`${preview.baseUrl}/?verify=1`, { waitUntil: "load", timeout: 30000 });
  await waitState(page, () => {
    const s = window.__HARBOR__?.state();
    return Boolean(s && (s.ready || s.error));
  }, "app ready or fatal error", 45000);
  const initial = await state(page);
  assert(initial && !initial.error, `app reported a fatal error: ${JSON.stringify(initial)}`);
  assert(initial.ready === true, "app did not become ready");
  assert(initial.phase === "grid", `expected phase grid, got ${initial.phase}`);
  assert(initial.racers === 4, `expected 4 racers, got ${initial.racers}`);
  assert(initial.step === 0, `expected step 0 before input, got ${initial.step}`);
  assert(initial.backend === "webgpu", `active renderer backend must be WebGPUBackend; got ${initial.backend} (${initial.backendDetail ?? "no detail"})`);
  assert(initial.webgpuDevice === true, "active WebGPU device was not available");
  pass("active native WebGPU backend", `${initial.backend} / ${initial.backendDetail}`);

  const canvas = page.locator("#harbor-canvas");
  await canvas.waitFor({ state: "visible" });
  const box = await canvas.boundingBox();
  assert(box && box.width >= 1200 && box.height >= 650, `canvas must fill the 1280x720 viewport, got ${JSON.stringify(box)}`);

  const startOverlay = page.locator('[data-testid="start-overlay"]');
  const pauseOverlay = page.locator('[data-testid="pause-overlay"]');
  const finishOverlay = page.locator('[data-testid="finish-overlay"]');
  assert(await startOverlay.isVisible(), "start overlay is not visible");
  const startText = (await startOverlay.innerText()).toUpperCase().replace(/\s+/g, " ");
  assert(startText.includes("HARBOR SPRINT") && startText.includes("1 LAP"), `start overlay copy missing: ${startText}`);
  assert(!(await finishOverlay.isVisible()), "finish overlay must start hidden");
  const finishText = (await finishOverlay.innerText()).toUpperCase();
  assert(finishText.includes("FINISH"), "finish overlay must contain readable FINISH copy");
  pass("start copy visible, finish copy present");

  const gridPng = await canvas.screenshot();
  const gridStats = await imageStats(page, gridPng);
  assert(gridStats.width >= 1200 && gridStats.height >= 650, `rendered canvas screenshot too small: ${JSON.stringify(gridStats)}`);
  assert(gridStats.mean > 8, `rendered canvas is too dark/blank: mean=${gridStats.mean.toFixed(1)}`);
  assert(gridStats.std > 6, `rendered canvas lacks image variance: std=${gridStats.std.toFixed(1)}`);
  assert(gridStats.nonDarkFraction > 0.5, `rendered canvas mostly blank: nonDark=${gridStats.nonDarkFraction.toFixed(2)}`);
  assert(gridStats.quantizedColors > 24, `rendered canvas lacks color detail: colors=${gridStats.quantizedColors}`);
  pass("nonblank grid render", `mean=${gridStats.mean.toFixed(1)} std=${gridStats.std.toFixed(1)} colors=${gridStats.quantizedColors}`);

  // Real keyboard: arrow throttle, then arrow steering while moving. No debug mutation or AI substitution.
  await page.keyboard.down("ArrowUp");
  await page.waitForTimeout(1100);
  const moving = await state(page);
  assert(moving.phase === "racing", `phase should be racing under throttle, got ${moving.phase}`);
  assert(moving.step > 40, `fixed-step sim did not advance under throttle: step=${moving.step}`);
  assert(moving.player.throttle > 0.9, `throttle input not applied: ${moving.player.throttle}`);
  assert(moving.player.speed > 2.5, `car did not accelerate from real key input: speed=${moving.player.speed}`);
  const movedFromGrid = Math.hypot(moving.player.x - initial.player.x, moving.player.z - initial.player.z);
  assert(movedFromGrid > 1.5, `car pose barely moved: ${movedFromGrid.toFixed(2)}m`);
  assert(!(await startOverlay.isVisible()), "start overlay should hide once racing");
  pass("real ArrowUp input moves player", `speed=${moving.player.speed.toFixed(1)}m/s moved=${movedFromGrid.toFixed(1)}m step=${moving.step}`);

  await page.keyboard.down("ArrowRight");
  await page.waitForTimeout(500);
  const steering = await state(page);
  // Sim +steer turns toward +x, which is screen-left for a chase camera looking along +z;
  // the app therefore feeds ArrowRight as negative steer so the car visibly steers right.
  assert(steering.player.steerInput < -0.5, `ArrowRight did not apply rightward screen steering: ${steering.player.steerInput}`);
  assert(Math.abs(steering.player.yaw - moving.player.yaw) > 0.015, "steering did not change heading while moving");
  await page.keyboard.up("ArrowRight");
  await page.keyboard.up("ArrowUp");
  pass("real ArrowRight input steers", `steer=${steering.player.steerInput.toFixed(2)} dyaw=${(steering.player.yaw - moving.player.yaw).toFixed(3)}`);

  const roadPng = await canvas.screenshot();
  assert(!roadPng.equals(gridPng), "canvas pixels did not change after driving (static image?)");
  const roadStats = await imageStats(page, roadPng);
  assert(roadStats.std > 6 && roadStats.nonDarkFraction > 0.4, `driving render blank: ${JSON.stringify(roadStats)}`);
  pass("render changes while driving", `mean=${roadStats.mean.toFixed(1)} std=${roadStats.std.toFixed(1)}`);

  // Pause freezes the simulation.
  await page.keyboard.press("Escape");
  const paused = await waitState(page, () => window.__HARBOR__?.state().phase === "paused", "paused phase");
  assert(await pauseOverlay.isVisible(), "pause overlay is not visible");
  const pausedStep = paused.step;
  await wait(400);
  const stillPaused = await state(page);
  assert(stillPaused.phase === "paused", "phase changed while paused");
  assert(stillPaused.step === pausedStep, `sim advanced while paused: ${pausedStep} -> ${stillPaused.step}`);
  pass("Escape pauses and freezes sim", `step held at ${pausedStep}`);

  await page.keyboard.press("Escape");
  const resumed = await waitState(page, () => window.__HARBOR__?.state().phase === "racing", "resumed phase");
  await wait(250);
  const afterResume = await state(page);
  assert(afterResume.step > resumed.step, "sim did not resume after second Escape");
  assert(!(await pauseOverlay.isVisible()), "pause overlay still visible after resume");
  pass("Escape resumes simulation", `step ${resumed.step} -> ${afterResume.step}`);

  // Reset via R: resetPlayer restores the last validated checkpoint reached so far.
  const preReset = await state(page);
  assert(preReset.player.nextCheckpoint !== 0, "drive should have crossed the start checkpoint before reset test");
  const expectedResetS = HARBOR.checkpoints[preReset.player.nextCheckpoint - 1].s;
  await page.keyboard.press("r");
  const reset = await waitFor(
    page,
    (s) => s.phase === "racing" && s.player.speed === 0 && arcGap(s.player.s, expectedResetS) < 0.05,
    "R reset to last checkpoint",
  );
  assert(reset.player.speed === 0, `R did not stop the car: speed=${reset.player.speed}`);
  assert(reset.phase === "racing", `R should return to racing, got ${reset.phase}`);
  assert(arcGap(preReset.player.s, expectedResetS) > 1, "test drive did not get far enough past the checkpoint to prove backward reset");
  await wait(200);
  const settled = await state(page);
  assert(settled.player.speed < 1, `car moved after reset without input: ${settled.player.speed}`);
  pass("R resets player with resetPlayer", `s=${preReset.player.s.toFixed(2)} -> checkpoint ${reset.player.s.toFixed(2)} speed=${settled.player.speed.toFixed(2)}`);

  // WASD is accepted too.
  await page.keyboard.down("w");
  await page.waitForTimeout(450);
  await page.keyboard.up("w");
  const wasd = await state(page);
  assert(wasd.player.speed > 0.8, `W key did not accelerate: ${wasd.player.speed}`);
  pass("WASD input works", `speed=${wasd.player.speed.toFixed(1)}m/s`);

  // Space handbrake: build a little speed, then verify a clear deceleration with no throttle.
  await page.keyboard.down("w");
  await wait(700);
  await page.keyboard.up("w");
  const preBrake = await state(page);
  await page.keyboard.down("Space");
  await wait(700);
  await page.keyboard.up("Space");
  const postBrake = await state(page);
  assert(preBrake.player.speed > 3.5, `handbrake setup speed too low: ${preBrake.player.speed}`);
  assert(postBrake.player.speed < preBrake.player.speed - 2, `Space did not slow the car: ${preBrake.player.speed} -> ${postBrake.player.speed}`);
  pass("Space handbrake slows car", `speed ${preBrake.player.speed.toFixed(1)} -> ${postBrake.player.speed.toFixed(1)}m/s`);

  // Focus loss: the window blur handler releases keys and auto-pauses; Esc resumes.
  await page.keyboard.down("w");
  await wait(150);
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  const blurPaused = await waitState(page, () => window.__HARBOR__?.state().phase === "paused", "focus-loss pause");
  await page.keyboard.up("w");
  assert((await pauseOverlay.innerText()).toUpperCase().includes("FOCUS LOST"), "pause overlay should explain focus loss");
  await wait(300);
  assert((await state(page)).step === blurPaused.step, "sim advanced after focus-loss pause");
  await page.keyboard.press("Escape");
  await waitState(page, () => window.__HARBOR__?.state().phase === "racing", "resume after focus loss");
  pass("focus loss auto-pauses and Esc resumes", `step held at ${blurPaused.step}`);

  assert(pageErrors.length === 0, `page errors: ${pageErrors.join(" | ")}`);
  assert(consoleErrors.length === 0, `console errors: ${consoleErrors.join(" | ")}`);
  assert(!(await page.locator('[data-testid="fatal"]').isVisible().catch(() => false)), "fatal overlay is visible");
  pass("no page/console errors");

  console.log("\nHARBOR SMOKE PASS");
} catch (err) {
  failed = true;
  console.error(`\nHARBOR SMOKE FAIL: ${err?.message ?? err}`);
} finally {
  try {
    await browser?.close();
  } catch {
    // ignore
  }
  stopPreview(preview);
}
process.exitCode = failed ? 1 : 0;
