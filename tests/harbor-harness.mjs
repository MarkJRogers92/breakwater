// Local verification harness: production build + `vite preview` + installed Chrome (WebGPU).
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import net from "node:net";
import path from "node:path";
import { chromium } from "playwright";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const VITE = path.join(ROOT, "node_modules", ".bin", "vite");

export function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

export function buildApp() {
  const result = spawnSync(VITE, ["build"], { cwd: ROOT, encoding: "utf8", env: process.env });
  if (result.status !== 0) {
    throw new Error(`production build failed (exit ${result.status})\n${result.stdout ?? ""}\n${result.stderr ?? ""}`);
  }
  return result.stdout;
}

export async function startPreview(port) {
  const child = spawn(VITE, ["preview", "--host", "127.0.0.1", "--port", String(port), "--strictPort"], {
    cwd: ROOT,
    stdio: ["ignore", "pipe", "pipe"],
    env: process.env,
  });
  let output = "";
  child.stdout.on("data", (chunk) => (output += chunk));
  child.stderr.on("data", (chunk) => (output += chunk));
  const baseUrl = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`preview exited ${child.exitCode}: ${output}`);
    try {
      const res = await fetch(baseUrl, { signal: AbortSignal.timeout(1500) });
      if (res.status < 500) return { child, baseUrl, output: () => output };
    } catch {
      // not listening yet
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  child.kill("SIGTERM");
  throw new Error(`preview did not start on ${baseUrl}: ${output}`);
}

export function stopPreview(preview) {
  if (!preview?.child || preview.child.exitCode !== null) return;
  preview.child.kill("SIGTERM");
}

export async function launchChrome() {
  return chromium.launch({
    channel: "chrome",
    headless: process.env.HARBOR_HEADFUL !== "1",
    args: [
      "--enable-unsafe-webgpu",
      "--ignore-gpu-blocklist",
      "--use-angle=metal",
      "--enable-features=WebGPU",
      "--hide-scrollbars",
    ],
  });
}

/** Decode a PNG inside the already-open page and return simple pixel statistics. */
export async function imageStats(page, pngBuffer) {
  return page.evaluate(async (base64) => {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(bitmap, 0, 0);
    const { data, width, height } = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
    const stride = Math.max(1, Math.floor((width * height) / 60000));
    let n = 0;
    let sum = 0;
    let sumSq = 0;
    let nonDark = 0;
    const colors = new Set();
    for (let p = 0; p < width * height; p += stride) {
      const i = p * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      sum += lum;
      sumSq += lum * lum;
      if (lum > 14) nonDark++;
      colors.add(((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4));
      n++;
    }
    const mean = sum / n;
    return {
      width,
      height,
      mean,
      std: Math.sqrt(Math.max(0, sumSq / n - mean * mean)),
      nonDarkFraction: nonDark / n,
      quantizedColors: colors.size,
    };
  }, pngBuffer.toString("base64"));
}

export function assert(condition, message) {
  if (!condition) throw new Error(message);
}
