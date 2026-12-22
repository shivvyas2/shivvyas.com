import { NEUTRAL_EYE } from "./projection.mjs";

const EYE_GAP_CM = 6.3;
// Eyes to mouth is about this many eye gaps. It keeps the size steady when the
// head turns sideways and the eyes look closer together.
const EYE_TO_MOUTH = 1.08;
const PX_PER_CM = 45;
// Real head movements at a desk are small, so exaggerate them.
const GAIN = 1.7;
const LIMIT = { x: 720, y: 460, near: 0.55, far: 1.5 };
const CALIBRATION_FRAMES = 10;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

// Full strength for small movements, levelling off so a big lean never throws
// anything off the page.
const soften = (value, limit) => limit * Math.tanh(value / limit);

// The visitor is whoever is closest, so the largest face wins.
export function pickFace(faces) {
  const area = (face) => (face.boundingBox?.width ?? 0) * (face.boundingBox?.height ?? 0);
  return faces.reduce((best, face) => (!best || area(face) > area(best) ? face : best), null);
}

// Head position in cm from the camera's axis, from keypoints normalised to the
// frame: 0 and 1 are the eyes, 3 is the mouth. `size` grows as the head nears.
export function measureHead(keypoints, aspect) {
  if (!keypoints || keypoints.length < 4) return null;
  const [a, b, , mouth] = keypoints;
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const gap = Math.hypot(a.x - b.x, (a.y - b.y) / aspect);
  const drop = Math.hypot(mouth.x - mid.x, (mouth.y - mid.y) / aspect);
  const size = Math.max(gap, drop / EYE_TO_MOUTH);
  if (!(size > 0.01)) return null;
  // The camera sees a mirror image: moving right moves you left in the frame.
  return { x: ((0.5 - mid.x) / size) * EYE_GAP_CM, y: ((mid.y - 0.5) / aspect / size) * EYE_GAP_CM, size };
}

// Learns how the visitor naturally sits, then reports movement from there.
export function createHeadPose() {
  const seen = [];
  let rest = null;
  return (head) => {
    if (!rest) {
      seen.push(head);
      if (seen.length < CALIBRATION_FRAMES) return { ...NEUTRAL_EYE };
      const mean = (key) => seen.reduce((sum, item) => sum + item[key], 0) / seen.length;
      rest = { x: mean("x"), y: mean("y"), size: mean("size") };
    }
    return {
      x: soften((head.x - rest.x) * PX_PER_CM * GAIN, LIMIT.x),
      y: soften((head.y - rest.y) * PX_PER_CM * GAIN, LIMIT.y),
      z: NEUTRAL_EYE.z * clamp(rest.size / head.size, LIMIT.near, LIMIT.far),
    };
  };
}

// One Euro filter: heavy smoothing while still (no jitter), light while moving
// (no lag). https://gery.casiez.net/1euro/
export function createOneEuro({ minCutoff = 1.1, beta = 0.006, dCutoff = 1 } = {}) {
  let value = null;
  let speed = 0;
  const alpha = (cutoff, dt) => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt));
  return (next, dt) => {
    if (value === null || dt <= 0) return (value = value ?? next);
    speed += alpha(dCutoff, dt) * ((next - value) / dt - speed);
    value += alpha(minCutoff + beta * Math.abs(speed), dt) * (next - value);
    return value;
  };
}
