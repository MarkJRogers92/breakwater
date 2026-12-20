import assert from "node:assert/strict";
import * as world from "../src/view/world.ts";
import { barrierGeometry } from "../src/view/track.ts";
import { HARBOR } from "../src/sim/index.ts";

// The locking bars belong on the short faces, never stretched over the long sides.
assert.equal(typeof world.containerGeometry, "function", "cargo needs separate side and door UVs");
for (const dims of [[2.44, 2.56, 6.06], [2.38, 2.52, 5.9]]) {
  const box = world.containerGeometry(...dims);
  const uv = box.getAttribute("uv"), normal = box.getAttribute("normal");
  for (const axis of ["getX", "getZ"]) for (const side of [-1, 1]) {
    const us = [], vs = [];
    for (let i = 0; i < uv.count; i++) {
      if (normal[axis](i) !== side) continue;
      us.push(uv.getX(i));
      vs.push(uv.getY(i));
    }
    assert.ok(Math.max(...vs) - Math.min(...vs) > 0.95, "full height of steel panel");
    const min = Math.min(...us), max = Math.max(...us);
    if (axis === "getX") assert.ok(min < 0.01 && max > 0.65 && max < 2/3, "corrugation only");
    else assert.ok(min > 2/3 && min < 0.68 && max > 0.99, "doors only");
  }
}
console.log("CARGO PASS — ship and yard sides and end doors use separate atlas panels");

// A triangle wrapping from the last UV to zero smears the whole tape into one metre.
for (const side of [-1, 1]) {
  const g = barrierGeometry(HARBOR, side);
  const uv = g.getAttribute("uv");
  for (let i = 0; i < g.index.count; i += 3) {
    const vs = [0, 1, 2].map(j => uv.getY(g.index.getX(i + j)));
    assert.ok(Math.max(...vs) - Math.min(...vs) < 0.5, "unbroken barrier pattern across start line");
  }
}
console.log("BARRIER PASS — both sides continuous through lap wrap");
