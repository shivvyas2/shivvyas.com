import test from "node:test";
import assert from "node:assert/strict";
import { NEUTRAL_EYE } from "../../../depth/lib/projection.mjs";
import { headOrbit } from "./headOrbit.mjs";

test("sitting still leaves the camera where it was", () => {
  const { yaw, pitch, zoom } = headOrbit(NEUTRAL_EYE);
  assert.ok(Math.abs(yaw) < 1e-9 && Math.abs(pitch) < 1e-9);
  assert.equal(zoom, 1);
});

test("the camera follows the head: right, up and closer", () => {
  const { yaw, pitch, zoom } = headOrbit({ x: 400, y: -200, z: NEUTRAL_EYE.z * 0.8 });
  assert.ok(yaw > 0 && pitch > 0 && zoom < 1);
});

test("the camera never drops below the desk or leaves the room", () => {
  const low = headOrbit({ x: 0, y: 5000, z: NEUTRAL_EYE.z * 5 });
  assert.ok(low.pitch >= -0.13);
  assert.ok(low.zoom <= 1.12);
});
