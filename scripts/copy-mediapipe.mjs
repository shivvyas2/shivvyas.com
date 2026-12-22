// Copies the face detector's engine into public/ so it is served from this site.
// Kept out of git (about 14 MB); visitors download it only after "View in 3D".
import { copyFileSync, mkdirSync } from "node:fs";

const from = "node_modules/@mediapipe/tasks-vision/wasm";
const to = "public/mediapipe/wasm";
mkdirSync(to, { recursive: true });
for (const file of ["vision_wasm_internal.js", "vision_wasm_internal.wasm"]) copyFileSync(`${from}/${file}`, `${to}/${file}`);
