import test from "node:test";
import assert from "node:assert/strict";
import { SKYLINE, WINDOW_X, placeLights } from "./cityLights.mjs";

test("every city light sits on the skyline picture, outside the window", () => {
  const { positions, tints, seeds } = placeLights();
  const [, y, z] = SKYLINE.center;
  assert.ok(seeds.length > 100);
  assert.equal(positions.length, seeds.length * 3);
  assert.equal(tints.length, seeds.length * 3);
  for (let i = 0; i < seeds.length; i++) {
    assert.ok(positions[i * 3] < WINDOW_X - 10);
    assert.ok(Math.abs(positions[i * 3 + 1] - y) <= SKYLINE.height / 2);
    assert.ok(Math.abs(positions[i * 3 + 2] - z) <= SKYLINE.width / 2);
  }
});
