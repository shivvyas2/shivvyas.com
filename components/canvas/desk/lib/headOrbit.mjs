import { NEUTRAL_EYE } from "../../../depth/lib/projection.mjs";

// How the visitor's head walks the camera around the desk. Turned up from
// life size: a small lean should be enough to see round the monitors.
const TURN = 2.1;
const TILT = 1.7;
const MAX_UP = 0.4;
const MAX_DOWN = 0.13; // stay above the worktop
const NEAREST = 0.68;
const FARTHEST = 1.12; // stay inside the room

// What the lens focuses on: the keyboard and laptop, mid desk.
export const FOCUS = [0, 0.5, 0.2];

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

// yaw: positive goes right. pitch: positive goes up. zoom: share of the usual distance.
export function headOrbit(eye) {
  return {
    yaw: Math.atan(eye.x / NEUTRAL_EYE.z) * TURN,
    pitch: clamp(Math.atan(-eye.y / NEUTRAL_EYE.z) * TILT, -MAX_DOWN, MAX_UP),
    zoom: clamp(eye.z / NEUTRAL_EYE.z, NEAREST, FARTHEST),
  };
}
