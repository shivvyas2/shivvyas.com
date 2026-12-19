import test from "node:test";
import assert from "node:assert/strict";
import { KEYS, KEY_INDEX, KEY_TONES, KEY_TRAVEL } from "./keyboardLayout.mjs";

test("all 68 switches have distinct keycodes and clearance to travel", () => {
  assert.equal(KEYS.length, 68);
  assert.equal(KEY_INDEX.size, KEYS.length);
  for (const [i, a] of KEYS.entries()) {
    for (const b of KEYS.slice(i + 1)) {
      assert.ok(Math.abs(a.x - b.x) > (a.w + b.w) / 2 || Math.abs(a.z - b.z) > (a.d + b.d) / 2,
        `${a.code} overlaps ${b.code}`);
    }
  }
});

test("index resolves common codes", () => {
  for (const code of ["KeyA", "Space", "Enter", "Escape", "ArrowUp", "Digit5"])
    assert.ok(KEY_INDEX.has(code), code);
  assert.equal(KEYS[KEY_INDEX.get("KeyA")].code, "KeyA");
});

test("every key sits inside the 1.87 x 0.69 case", () => {
  for (const k of KEYS) {
    assert.ok(Math.abs(k.x) + k.w / 2 <= 0.935, k.code);
    assert.ok(Math.abs(k.z) + k.d / 2 <= 0.345, k.code);
  }
});

test("space and enter keep the modeled sizes and tones", () => {
  const space = KEYS[KEY_INDEX.get("Space")];
  assert.ok(space.w > 0.65 && space.tone === "slate");
  const enter = KEYS[KEY_INDEX.get("Enter")];
  assert.ok(enter.w > 0.22 && enter.tone === "orange");
  assert.equal(KEYS[KEY_INDEX.get("Escape")].tone, "orange");
  assert.ok(KEY_TONES.light && KEY_TRAVEL > 0);
});
