// The screen is a pane of glass at z = 0. The eye sits in front of it at
// (x, y, z), in CSS pixels from the screen centre, y pointing down.
// Positive depth is in front of the glass, negative is behind it.

// About 60 cm from a desktop display.
export const NEUTRAL_EYE = { x: 0, y: 0, z: 2270 };

// How far the mouse can move the pretend eye: roughly a comfortable lean.
const REACH = { x: 560, y: 320 };

export function pointerToEye(clientX, clientY, width, height) {
  const unit = (value, size) => Math.min(1, Math.max(-1, (value / Math.max(size, 1)) * 2 - 1));
  return {
    x: unit(clientX, width) * REACH.x,
    y: unit(clientY, height) * REACH.y,
    z: NEUTRAL_EYE.z,
  };
}

// Where a layer at depth z lands on the glass, relative to its own centre.
export function layerShift(eye, z) {
  // Similar triangles: the eye is eye.z from the glass and eye.z - z from the layer.
  const toLayer = eye.z - z;
  return {
    x: (-eye.x * z) / toLayer,
    y: (-eye.y * z) / toLayer,
    scale: eye.z / toLayer,
  };
}
