import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { DepthOfField, EffectComposer, HueSaturation, ToneMapping } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import { Vector3 } from "three";
import { FOCUS } from "./lib/headOrbit.mjs";

const focus = new Vector3(...FOCUS);
const eye = new Vector3();
const SHARP = 26; // units either side of the focus before the blur is full; keeps the bookshelf readable
const BLUR = 3.5;

/**
 * Camera-style blur: the desk is sharp, the room softens with distance and the
 * city is fully out of focus. Loaded only in 3D mode.
 */
export default function LensBlur({ strength }) {
  const effect = useRef(null);
  useFrame(({ camera }) => {
    if (!effect.current) return;
    // Measured here because the camera sits on a rig, so its own position isn't
    // where it is in the room.
    const { cocMaterial } = effect.current;
    cocMaterial.worldFocusDistance = camera.getWorldPosition(eye).distanceTo(focus);
    cocMaterial.worldFocusRange = SHARP;
    effect.current.bokehScale = BLUR * strength.current;
  });
  return (
    <EffectComposer multisampling={4}>
      <DepthOfField ref={effect} bokehScale={0} resolutionScale={0.5} />
      {/* The composer turns off three's own tone mapping; put the same one back. */}
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      {/* That curve drains colour from dim scenes; put some back. */}
      <HueSaturation saturation={0.16} />
    </EffectComposer>
  );
}
