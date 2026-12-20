// Check the stationary chase crop, not moving cars or HUD pixels.
import { readFile } from "node:fs/promises";
import { assert, launchChrome } from "./harbor-harness.mjs";

const data = await readFile(`${process.argv[2]}/harbor-hero-crop-600x480.png`);
const browser = await launchChrome();
try {
  const page = await browser.newPage();
  const spill = await page.evaluate(async (png) => {
    const bytes = Uint8Array.from(atob(png), c => c.charCodeAt(0));
    const frame = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
    const ctx = new OffscreenCanvas(frame.width, frame.height).getContext("2d");
    ctx.drawImage(frame, 0, 0);
    // Red spill below each lamp pair should separate from the dark central road.
    return [105, 205, 305].map(x => {
      const { data } = ctx.getImageData(x, 425, 80, 50);
      let red = 0;
      for (let i = 0; i < data.length; i += 4) red += data[i] - data[i + 1];
      return red / (80 * 50);
    });
  }, data.toString("base64"));
  const [left, centre, right] = spill;
  assert(Math.min(left, right) > centre + 5, `expected two tail reflections, got ${spill}`);
  console.log("TAIL PASS — road red contrast (left/centre/right)", spill);
} finally {
  await browser.close();
}
