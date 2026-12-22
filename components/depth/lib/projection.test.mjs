import test from "node:test";
import assert from "node:assert/strict";
import { NEUTRAL_EYE, layerShift, pointerToEye } from "./projection.mjs";

const right = { ...NEUTRAL_EYE, x: 500 };
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} should equal ${b}`);

test("a layer on the glass never moves or grows", () => {
  const { x, y, scale } = layerShift({ x: 500, y: -200, z: 1500 }, 0);
  near(x, 0);
  near(y, 0);
  near(scale, 1);
});

test("front layers move against the head, back layers move with it", () => {
  assert.ok(layerShift(right, 300).x < 0);
  assert.ok(layerShift(right, -300).x > 0);
});

test("the shift follows the line from the eye through the layer", () => {
  const { x, y, scale } = layerShift({ x: 100, y: 50, z: 1000 }, 500);
  near(x, -100);
  near(y, -50);
  near(scale, 2);
});

test("leaning in enlarges front layers and shrinks back layers", () => {
  const close = { ...NEUTRAL_EYE, z: 1500 };
  assert.ok(layerShift(close, 300).scale > layerShift(NEUTRAL_EYE, 300).scale);
  assert.ok(layerShift(close, -300).scale < layerShift(NEUTRAL_EYE, -300).scale);
});

test("the pointer maps to the eye, centred and limited at the edges", () => {
  assert.deepEqual(pointerToEye(500, 400, 1000, 800), NEUTRAL_EYE);
  assert.deepEqual(pointerToEye(5000, 400, 1000, 800), pointerToEye(1000, 400, 1000, 800));
});
