import brightest from "./cityLights.data.mjs";

// The glass wall is the left wall (x = -10.2). Far beyond it hangs one flat
// picture of the city, sized to match the camera in scripts/model/room/city.py.
export const WINDOW_X = -10.2;
export const SKYLINE = { width: 150, height: 75, center: [-60, 0.5, -15] };

const LIGHTS = 260; // few enough that the buildings still show between them
const VALUES = 5; // across, up, red, green, blue

// One light on each of the picture's brightest windows.
export function placeLights() {
  const count = Math.min(LIGHTS, brightest.length / VALUES);
  const positions = new Float32Array(count * 3);
  const tints = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  const [x, y, z] = SKYLINE.center;
  for (let i = 0; i < count; i++) {
    const [across, up, ...color] = brightest.slice(i * VALUES, (i + 1) * VALUES);
    // Seen from inside, the picture's left edge is the near end of the room (+z).
    positions.set([x + 0.1, y + (up - 0.5) * SKYLINE.height, z - (across - 0.5) * SKYLINE.width], i * 3);
    tints.set(color, i * 3);
    seeds[i] = ((i + 1) * 0.27813) % 1;
  }
  return { positions, tints, seeds };
}
