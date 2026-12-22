import { useSyncExternalStore } from "react";
import { NEUTRAL_EYE } from "./lib/projection.mjs";

export type Eye = { x: number; y: number; z: number };
export type DepthMode = "off" | "starting" | "camera" | "pointer";

// Shared by the page and the desk canvas (a separate React renderer). The eye
// lives outside React so a moving head never re-renders anything.
// The camera signal is already smoothed, so it gets less easing here.
const EASE_MS = { off: 90, starting: 90, pointer: 90, camera: 35 };
const REVEAL_MS = 380;
const SETTLED = 0.2;

let mode: DepthMode = "off";
let eye: Eye = { ...NEUTRAL_EYE };
let target: Eye = { ...NEUTRAL_EYE };
// 0 = flat page, 1 = full depth. Eases in so the page visibly pops open.
let reveal = 0;
let frame = 0;
let last = 0;
const modeListeners = new Set<() => void>();
const eyeListeners = new Set<(eye: Eye) => void>();

function tick(now: number) {
  const step = 1 - Math.exp(-Math.min(now - last, 100) / EASE_MS[mode]);
  const revealStep = 1 - Math.exp(-Math.min(now - last, 100) / REVEAL_MS);
  last = now;
  const full = mode === "off" ? 0 : 1;
  reveal += (full - reveal) * revealStep;
  if (Math.abs(full - reveal) < 0.002) reveal = full;
  const gap = Math.max(Math.abs(target.x - eye.x), Math.abs(target.y - eye.y), Math.abs(target.z - eye.z));
  const settled = gap < SETTLED && reveal === full;
  eye = settled
    ? { ...target }
    : {
        x: eye.x + (target.x - eye.x) * step,
        y: eye.y + (target.y - eye.y) * step,
        z: eye.z + (target.z - eye.z) * step,
      };
  frame = settled ? 0 : requestAnimationFrame(tick);
  eyeListeners.forEach((listener) => listener(eye));
}

export function setEyeTarget(next: Eye) {
  target = next;
  if (frame) return;
  last = performance.now();
  frame = requestAnimationFrame(tick);
}

export const getEye = () => eye;
export const getReveal = () => reveal;
export const getDepthMode = () => mode;

export function onEye(listener: (eye: Eye) => void) {
  eyeListeners.add(listener);
  return () => {
    eyeListeners.delete(listener);
  };
}

export function setDepthMode(next: DepthMode) {
  if (next === mode) return;
  mode = next;
  document.documentElement.toggleAttribute("data-view-3d", mode !== "off");
  if (mode === "off") reveal = 0;
  if (mode === "off" || mode === "starting") setEyeTarget({ ...NEUTRAL_EYE });
  modeListeners.forEach((listener) => listener());
}

export const toggleDepth = () => setDepthMode(mode === "off" ? "starting" : "off");

export function onDepthMode(listener: () => void) {
  modeListeners.add(listener);
  return () => {
    modeListeners.delete(listener);
  };
}

export const useDepthMode = () => useSyncExternalStore(onDepthMode, getDepthMode, () => "off" as DepthMode);
