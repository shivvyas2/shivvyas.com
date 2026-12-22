import test from "node:test";
import assert from "node:assert/strict";
import { NEUTRAL_EYE } from "./projection.mjs";
import { createHeadPose, createOneEuro, measureHead, pickFace } from "./headPose.mjs";

const ASPECT = 4 / 3;
// A face centred at (x, y) in the frame; `gap` is the distance between the eyes.
const face = (x, y, gap = 0.1) => [
  { x: x - gap / 2, y },
  { x: x + gap / 2, y },
  { x, y: y + gap * 0.6 },
  { x, y: y + gap * 1.08 * ASPECT },
];
const settled = () => {
  const pose = createHeadPose();
  for (let i = 0; i < 10; i++) pose(measureHead(face(0.45, 0.4), ASPECT));
  return pose;
};

test("wherever the visitor sits becomes the neutral position", () => {
  const eye = settled()(measureHead(face(0.45, 0.4), ASPECT));
  assert.ok(Math.abs(eye.x) < 1e-6 && Math.abs(eye.y) < 1e-6);
  assert.ok(Math.abs(eye.z - NEUTRAL_EYE.z) < 1e-6);
});

test("moving right appears further left in the camera and gives a positive x", () => {
  assert.ok(settled()(measureHead(face(0.35, 0.4), ASPECT)).x > 100);
});

test("moving down gives a positive y, leaning in brings the eye closer", () => {
  assert.ok(settled()(measureHead(face(0.45, 0.5), ASPECT)).y > 50);
  assert.ok(settled()(measureHead(face(0.45, 0.4, 0.13), ASPECT)).z < NEUTRAL_EYE.z * 0.85);
});

test("turning the head sideways does not read as moving away", () => {
  const turned = face(0.45, 0.4);
  turned[0].x = 0.42;
  turned[1].x = 0.48;
  assert.ok(Math.abs(settled()(measureHead(turned, ASPECT)).z - NEUTRAL_EYE.z) < 1);
});

test("missing or collapsed keypoints are ignored", () => {
  assert.equal(measureHead(undefined, ASPECT), null);
  assert.equal(measureHead(face(0.5, 0.5, 0), ASPECT), null);
});

test("the closest of several faces is followed", () => {
  const small = { boundingBox: { width: 20, height: 20 } };
  const large = { boundingBox: { width: 90, height: 90 } };
  assert.equal(pickFace([small, large]), large);
  assert.equal(pickFace([]), null);
});

test("the filter calms jitter but keeps up with real movement", () => {
  const still = createOneEuro();
  let out = 0;
  for (let i = 0; i < 60; i++) out = still(i % 2 ? 6 : -6, 1 / 30);
  assert.ok(Math.abs(out) < 2, `jitter left: ${out}`);
  const moving = createOneEuro();
  moving(0, 1 / 30);
  for (let i = 0; i < 8; i++) out = moving(500, 1 / 30);
  assert.ok(out > 430, `lagging at ${out}`);
});
