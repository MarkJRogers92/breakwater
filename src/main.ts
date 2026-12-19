// Breakwater — Harbor Sprint. First playable Harbor slice on Three.js WebGPURenderer.
// Simulation is the untouched src/sim model; this file only feeds keyboard input and renders snapshots.
import * as THREE from "three/webgpu";
import {
  FIXED_DT,
  HARBOR,
  HERO_CAR,
  createRace,
  resetPlayer,
  snapshotRace,
  stepRace,
  type RaceInput,
  type RaceSnapshot,
  type RaceState,
} from "./sim/index.ts";
import { buildCars, syncCars, type CarVisual } from "./view/cars.ts";
import { buildTrack } from "./view/track.ts";
import { setupAtmosphere, buildPortWorld } from "./view/world.ts";

type Phase = "grid" | "racing" | "paused" | "finished" | "fatal";
type DebugState = {
  ready: boolean;
  error: string | null;
  backend: string;
  backendDetail: string;
  webgpuDevice: boolean;
  phase: Phase;
  step: number;
  time: number;
  racers: number;
  canvas: { width: number; height: number };
  player: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    speed: number;
    s: number;
    lateral: number;
    throttle: number;
    steerInput: number;
    steerAngle: number;
    lap: number;
    lapsCompleted: number;
    nextCheckpoint: number;
    place: number;
    finished: boolean;
  };
  zone: { id: string; name: string; startS: number; endS: number } | null;
};

const RACER_COUNT = 4;
const MAX_STEPS_PER_FRAME = 8;
const MAX_FRAME_DT = 0.1;

type GpuDeviceLike = {
  createCommandEncoder?: unknown;
  queue?: { submit?: unknown; onSubmittedWorkDone?: () => Promise<unknown> };
};

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el as T;
}

function fmtTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) seconds = 0;
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  const ms = Math.floor((seconds - Math.floor(seconds)) * 1000);
  return `${m}:${String(s).padStart(2, "0")}.${String(ms).padStart(3, "0")}`;
}

function regionAt(s: number): string {
  for (const r of HARBOR.regions) {
    if (r.endS > r.startS ? s >= r.startS && s < r.endS : s >= r.startS || s < r.endS) return r.label;
  }
  return HARBOR.name;
}

function slingshotLabel(snap: RaceSnapshot): { text: string; cls: string } {
  const p = snap.player;
  if (p.boost.active) return { text: `BOOST ${p.boost.time.toFixed(1)}s`, cls: "rewarded" };
  if (p.boost.slingshot === "charging") return { text: `SLINGSHOT CHARGE ${Math.round(p.boost.charge * 100)}%`, cls: "charging" };
  if (p.boost.slingshot === "rewarded") return { text: "SLINGSHOT AWARDED", cls: "rewarded" };
  if (p.boost.slingshot === "failed") return { text: "SLINGSHOT LOST", cls: "failed" };
  const z = HARBOR.zones[0];
  if (z && p.track.s >= z.startS && p.track.s < z.endS) return { text: "DRIFT BEND · SLINGSHOT ZONE", cls: "charging" };
  return { text: "SLINGSHOT READY", cls: "" };
}

async function boot(): Promise<void> {
  const params = new URL(location.href).searchParams;
  const verify = params.get("verify") === "1";
  const wheelView = verify ? params.get("wheel") : null;
  const verifyView = verify ? params.get("view") : null;
  const canvas = byId<HTMLCanvasElement>("harbor-canvas");
  const startOverlay = byId<HTMLElement>("start-overlay");
  const pauseOverlay = byId<HTMLElement>("pause-overlay");
  const finishOverlay = byId<HTMLElement>("finish-overlay");
  const fatalOverlay = byId<HTMLElement>("fatal");
  const fatalDetail = byId<HTMLElement>("fatal-detail");
  const pauseReason = byId<HTMLElement>("pause-reason");
  const hudPos = byId<HTMLElement>("hud-pos");
  const hudLap = byId<HTMLElement>("hud-lap");
  const hudTime = byId<HTMLElement>("hud-time");
  const hudSpeed = byId<HTMLElement>("hud-speed");
  const hudRegion = byId<HTMLElement>("hud-region");
  const hudSlingshot = byId<HTMLElement>("hud-slingshot");
  const finishResult = byId<HTMLElement>("finish-result");
  const finishSub = byId<HTMLElement>("finish-sub");

  let phase: Phase = "grid";
  let ready = false;
  let error: string | null = null;
  let backend = "pending";
  let backendDetail = "not initialised";
  let webgpuDevice = false;
  let race: RaceState = createRace(HARBOR, HERO_CAR, 1, { racerCount: RACER_COUNT });
  let renderer: THREE.WebGPURenderer | null = null;
  let trackReturn: { startLights: THREE.Mesh[] } | null = null;

  const debugState = (): DebugState => {
    const snap = snapshotRace(race);
    const p = snap.player;
    const z = HARBOR.zones[0];
    return {
      ready,
      error,
      backend,
      backendDetail,
      webgpuDevice,
      phase,
      step: snap.step,
      time: snap.time,
      racers: snap.racers.length,
      canvas: { width: canvas.width, height: canvas.height },
      player: {
        x: p.pose.x,
        y: p.pose.y,
        z: p.pose.z,
        yaw: p.pose.yaw,
        speed: p.velocity.speed,
        s: p.track.s,
        lateral: p.track.lateral,
        throttle: p.inputs.throttle,
        steerInput: p.inputs.steer,
        steerAngle: p.steer,
        lap: p.race.lap,
        lapsCompleted: p.race.lapsCompleted,
        nextCheckpoint: p.race.nextCheckpoint,
        place: p.race.place,
        finished: p.race.finished,
      },
      zone: z ? { id: z.id, name: z.name, startS: z.startS, endS: z.endS } : null,
    };
  };

  if (verify) {
    // Read-only local verification hook; only installed for ?verify=1. No mutation methods.
    const view = Object.freeze({ state: (): DebugState => debugState() });
    Object.defineProperty(window, "__HARBOR__", { value: view, writable: false, configurable: false, enumerable: false });
  }

  const fail = (err: unknown): void => {
    error = err instanceof Error ? err.message : String(err);
    phase = "fatal";
    ready = false;
    console.error("Breakwater fatal:", err);
    try {
      renderer?.dispose();
    } catch {
      // ignore dispose failure
    }
    for (const el of [startOverlay, pauseOverlay, finishOverlay]) el.classList.add("hidden");
    fatalDetail.textContent = `Breakwater requires native WebGPU. ${error}`;
    fatalOverlay.classList.remove("hidden");
  };

  try {
    renderer = new THREE.WebGPURenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
    await renderer.init();

    // Reject any silent WebGL fallback: the active backend must be Three's WebGPUBackend with a real device.
    const b = renderer.backend as unknown as {
      isWebGPUBackend?: boolean;
      isWebGLBackend?: boolean;
      device?: GpuDeviceLike;
      constructor?: { name?: string };
    };
    const activeWebGPU = b.isWebGPUBackend === true && b.isWebGLBackend !== true;
    const device = b.device;
    webgpuDevice = Boolean(
      device &&
        typeof device.createCommandEncoder === "function" &&
        typeof device.queue?.submit === "function" &&
        typeof device.queue?.onSubmittedWorkDone === "function",
    );
    backend = activeWebGPU ? "webgpu" : b.isWebGLBackend ? "webgl" : "unknown";
    backendDetail = activeWebGPU ? "WebGPUBackend" : (b.constructor?.name ?? "unknown");
    if (!activeWebGPU || !webgpuDevice) {
      throw new Error(`Active renderer backend is ${backendDetail}, not a native WebGPUBackend with a GPU device. WebGL fallback is disabled.`);
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0a1524);
    setupAtmosphere(renderer, scene);
    buildPortWorld(scene, HARBOR);
    const track = buildTrack(HARBOR);
    trackReturn = track;
    scene.add(track.group);
    const cars: CarVisual[] = buildCars(scene, RACER_COUNT);

    const camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.1, 1600);
    const camPos = new THREE.Vector3();
    const camLook = new THREE.Vector3();
    const wantPos = new THREE.Vector3();
    const wantLook = new THREE.Vector3();
    let camInit = false;

    const snapInitial = snapshotRace(race);
    syncCars(cars, snapInitial, HARBOR, 0, true);

    const updateCamera = (snap: RaceSnapshot, dt: number, forceSnap: boolean): void => {
      const r = snap.racers[0];
      const yaw = r.pose.yaw;
      const fx = Math.sin(yaw);
      const fz = Math.cos(yaw);
      const rx = Math.cos(yaw); // sim +lateral (screen-left when facing +z)
      const rz = -Math.sin(yaw);
      const speedFrac = THREE.MathUtils.clamp(r.velocity.speed / HERO_CAR.maxSpeed, 0, 1);
      const gridBlend = phase === "grid" ? 1 : THREE.MathUtils.clamp(1 - r.velocity.speed / 7, 0, 1);
      // Keep the camera closer than the minimum car-car following gap (4.3 m centres + 2.15 m nose),
      // so rivals tailgating the player pass under/behind the camera instead of clipping into frame.
      const dist = 6.25 + speedFrac * 1.0 + gridBlend * 0.45;
      const height = 2.62 + speedFrac * 0.3 + gridBlend * 0.5;
      // On the grid, slide slightly toward screen-right so the rival on the left does not crowd the view.
      const shoulder = -gridBlend * 1.3;
      wantPos.set(r.pose.x - fx * dist + rx * shoulder, r.pose.y + height, r.pose.z - fz * dist + rz * shoulder);
      const lookAhead = 6.2 + speedFrac * 4.8;
      wantLook.set(r.pose.x + fx * lookAhead, r.pose.y + 1.05, r.pose.z + fz * lookAhead);
      // Low verification view for arch clearance; follows the real car without changing its pose.
      if (wheelView === "left" || wheelView === "right") {
        const offset = wheelView === "left" ? 2.8 : -2.8;
        wantPos.set(r.pose.x + rx * offset - fx * 0.65, r.pose.y + 0.8, r.pose.z + rz * offset - fz * 0.65);
        wantLook.set(r.pose.x, r.pose.y + 0.69, r.pose.z);
      }
      // Verification-only three-quarter front view for the fascia/headlight pass (read-only).
      if (verifyView === "front") {
        wantPos.set(r.pose.x + fx * 3.4 + rx * 1.9, r.pose.y + 0.78, r.pose.z + fz * 3.4 + rz * 1.9);
        wantLook.set(r.pose.x, r.pose.y + 0.64, r.pose.z);
      }

      const needSnap = forceSnap || !camInit || camPos.distanceTo(wantPos) > 16;
      if (needSnap) {
        camPos.copy(wantPos);
        camLook.copy(wantLook);
        camInit = true;
      } else {
        const k = 1 - Math.exp(-Math.max(0, dt) * 5.0);
        camPos.lerp(wantPos, k);
        camLook.lerp(wantLook, 1 - Math.exp(-Math.max(0, dt) * 7.0));
      }
      camera.position.copy(camPos);
      camera.lookAt(camLook);
      const fovTarget = wheelView === "left" || wheelView === "right" || verifyView === "front" ? 72 : 56 + speedFrac * 8.5;
      camera.fov += (fovTarget - camera.fov) * (needSnap ? 1 : 1 - Math.exp(-Math.max(0, dt) * 3));
      camera.updateProjectionMatrix();
    };

    updateCamera(snapInitial, 0, true);

    // keys / phase transitions
    const keys = new Set<string>();
    const UP = new Set(["ArrowUp", "KeyW"]);
    const DOWN = new Set(["ArrowDown", "KeyS"]);
    const LEFT = new Set(["ArrowLeft", "KeyA"]);
    const RIGHT = new Set(["ArrowRight", "KeyD"]);
    const DRIVE_KEYS = new Set([...UP, ...DOWN, ...LEFT, ...RIGHT, "Space"]);
    const readInput = (): RaceInput => {
      let steer = 0;
      // Sim +steer turns toward +x, which reads as screen-left for the chase camera looking along +z.
      if ([...LEFT].some((k) => keys.has(k))) steer += 1;
      if ([...RIGHT].some((k) => keys.has(k))) steer -= 1;
      return {
        throttle: [...UP].some((k) => keys.has(k)) ? 1 : 0,
        brake: [...DOWN].some((k) => keys.has(k)) ? 1 : 0,
        steer,
        handbrake: keys.has("Space"),
      };
    };
    let lightState = "";
    const updateStartLights = (): void => {
      if (!trackReturn) return;
      const state = phase === "racing" ? "green" : phase === "paused" ? "amber" : phase === "finished" ? "green" : "grid";
      if (state === lightState) return;
      lightState = state;
      trackReturn.startLights.forEach((lens, i) => {
        const mat = lens.material as THREE.MeshBasicNodeMaterial;
        if (state === "green") mat.color.setHex(0x38ff8c);
        else if (state === "amber") mat.color.setHex(0xffb14d);
        else mat.color.setHex(i < 2 ? 0xff3b2e : 0x3a1410);
      });
    };

    const hideStart = (): void => {
      startOverlay.classList.add("hidden");
    };
    const showPause = (reason: string): void => {
      pauseReason.textContent = reason;
      pauseOverlay.classList.remove("hidden");
      finishOverlay.classList.add("hidden");
    };
    const hidePause = (): void => {
      pauseOverlay.classList.add("hidden");
    };

    const pause = (reason = "Simulation and chase camera are frozen."): void => {
      if (phase !== "racing") return;
      phase = "paused";
      keys.clear();
      showPause(reason);
      updateStartLights();
    };
    const resume = (): void => {
      if (phase !== "paused") return;
      phase = "racing";
      hidePause();
      last = performance.now();
      acc = 0;
      updateStartLights();
    };
    const startRace = (): void => {
      if (phase !== "grid") return;
      phase = "racing";
      hideStart();
      last = performance.now();
      acc = 0;
      updateStartLights();
    };
    const doReset = (): void => {
      keys.clear();
      if (phase === "finished") {
        race = createRace(HARBOR, HERO_CAR, 1, { racerCount: RACER_COUNT });
        phase = "grid";
        acc = 0;
        finishOverlay.classList.add("hidden");
        hidePause();
        startOverlay.classList.remove("hidden");
        resetCam = true;
        updateStartLights();
        return;
      }
      resetPlayer(race);
      resetCam = true;
      if (phase === "grid") {
        acc = 0;
      }
    };

    const onKeyDown = (e: KeyboardEvent): void => {
      if (DRIVE_KEYS.has(e.code)) e.preventDefault();
      if (e.code === "Escape") {
        e.preventDefault();
        if (phase === "racing") pause();
        else if (phase === "paused") resume();
        return;
      }
      if (e.code === "KeyR") {
        if (!e.repeat) doReset();
        e.preventDefault();
        return;
      }
      if (DRIVE_KEYS.has(e.code)) {
        keys.add(e.code);
        if (phase === "grid" && UP.has(e.code)) startRace();
      }
    };
    const onKeyUp = (e: KeyboardEvent): void => {
      if (DRIVE_KEYS.has(e.code)) {
        e.preventDefault();
        keys.delete(e.code);
      }
    };
    window.addEventListener("keydown", onKeyDown, { passive: false });
    window.addEventListener("keyup", onKeyUp, { passive: false });
    window.addEventListener("blur", () => {
      keys.clear();
      if (phase === "racing") pause("Focus lost — session held. Press Esc to resume.");
    });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        keys.clear();
        if (phase === "racing") pause("Tab hidden — session held. Press Esc to resume.");
        last = performance.now();
        acc = 0;
      }
    });
    window.addEventListener("resize", () => {
      renderer?.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
      renderer?.setSize(window.innerWidth, window.innerHeight, false);
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
    });

    const updateHud = (snap: RaceSnapshot): void => {
      const p = snap.player;
      const n = snap.racers.length;
      hudPos.innerHTML = `P${p.race.place} <small>/ ${n}</small>`;
      hudLap.innerHTML = `${Math.min(p.race.lap, snap.lapCount)} <small>/ ${snap.lapCount}</small>`;
      const shownTime = p.race.finished && p.race.finishTime !== null ? p.race.finishTime : snap.time;
      hudTime.textContent = fmtTime(shownTime);
      hudSpeed.textContent = String(Math.round(p.velocity.speed * 3.6));
      hudRegion.textContent = regionAt(p.track.s).toUpperCase();
      const sl = slingshotLabel(snap);
      hudSlingshot.textContent = sl.text;
      hudSlingshot.className = `slingshot ${sl.cls}`;
    };

    const showFinish = (snap: RaceSnapshot): void => {
      const p = snap.player;
      const place = p.race.place;
      const t = p.race.finishTime ?? snap.time;
      finishResult.textContent = `P${place} · ${fmtTime(t)}`;
      finishSub.textContent =
        place === 1
          ? "Harbor Sprint won under the gantry — the dock straight is yours."
          : `P${place} at Breakwater Harbor. The dock straight is waiting for another run.`;
      finishOverlay.classList.remove("hidden");
      hidePause();
    };

    // first frame, synchronously submitted, then mark ready
    renderer.render(scene, camera);
    await device!.queue!.onSubmittedWorkDone!();

    let last = performance.now();
    let acc = 0;
    let resetCam = false;
    let prevPhase: Phase = phase;

    const frame = (now: number): void => {
      requestAnimationFrame(frame);
      const rawDt = (now - last) / 1000;
      last = now;
      if (!Number.isFinite(rawDt) || rawDt < 0) return;
      const dt = Math.min(rawDt, MAX_FRAME_DT);
      let simDt = 0;

      if (phase === "racing") {
        acc += dt;
        const input = readInput();
        let steps = 0;
        while (acc >= FIXED_DT && steps < MAX_STEPS_PER_FRAME) {
          stepRace(race, input);
          acc -= FIXED_DT;
          simDt += FIXED_DT;
          steps++;
          if (race.finished) break;
        }
        if (steps === MAX_STEPS_PER_FRAME) {
          // Bounded catch-up: never let a backlog spiral past two fixed steps of latency.
          acc = Math.min(acc, FIXED_DT * 2);
        }
      } else {
        acc = 0;
      }

      if (phase === "racing" && race.finished) {
        phase = "finished";
        keys.clear();
        acc = 0;
        simDt = 0;
      }

      const snap = snapshotRace(race);
      if (prevPhase !== phase) {
        prevPhase = phase;
        updateStartLights();
      }
      if (phase === "finished" && snap.player.race.finished) {
        showFinish(snap);
      }
      if (phase === "finished" && simDt > 0) simDt = 0;
      syncCars(cars, snap, HARBOR, simDt, resetCam);
      if (resetCam) {
        // wheels stopped and transforms snapped; steering state reset too
        for (const car of cars) car.steerAngle = 0;
        resetCam = false;
      }
      updateCamera(snap, dt, false);
      updateHud(snap);
      updateStartLights();
      renderer!.render(scene, camera);
    };

    updateHud(snapInitial);
    updateStartLights();
    ready = true;
    requestAnimationFrame(frame);
  } catch (err) {
    fail(err);
  }
}

void boot();
