import { Suspense, lazy, useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { MathUtils, Quaternion, Vector3 } from "three";
import { getDepthMode, getEye, onDepthMode, onEye, useDepthMode } from "@/components/depth/depthStore";
import SceneBoundary from "@/components/Loader/SceneBoundary";
import { heroLook } from "./CameraDirector";
import { headOrbit } from "./lib/headOrbit.mjs";
import { useDesk } from "./useDesk";

const LensBlur = lazy(() => import("./LensBlur"));
const Room = lazy(() => import("./Room"));

// Stand closer with a wider lens: the desk stays the same size, but near things
// loom and far things fall away.
const WIDE = 0.7;
const UP = new Vector3(0, 1, 0);
const arm = new Vector3();
const right = new Vector3();
const tilt = new Quaternion();

/**
 * Walks the camera around the desk as the visitor's head moves. The camera is a
 * child of this rig, so CameraDirector and OrbitControls still own its position
 * and the rig only turns it about the point it looks at.
 */
export default function HeadRig() {
  const camera = useThree((s) => s.camera);
  const scene = useThree((s) => s.scene);
  const invalidate = useThree((s) => s.invalidate);
  const mode = useDesk((s) => s.mode);
  const on = useDepthMode() !== "off";
  const rig = useRef(null);
  const strength = useRef(0);

  useEffect(() => {
    const holder = rig.current;
    holder.add(camera);
    return () => {
      holder.remove(camera);
      camera.updateMatrixWorld();
    };
  }, [camera, scene]);

  useEffect(() => {
    const stops = [onEye(() => invalidate()), onDepthMode(() => invalidate())];
    return () => stops.forEach((stop) => stop());
  }, [invalidate]);

  useFrame((_, delta) => {
    const goal = getDepthMode() !== "off" && mode === "hero" ? 1 : 0;
    if (!goal && !strength.current) return;
    strength.current = MathUtils.damp(strength.current, goal, goal ? 3.5 : 7, Math.min(delta, 0.05));
    if (Math.abs(goal - strength.current) < 0.002) strength.current = goal;
    else invalidate();

    const holder = rig.current;
    const centre = heroLook.current;
    camera.updateProjectionMatrix();
    if (!strength.current || !centre) {
      holder.position.set(0, 0, 0);
      holder.quaternion.identity();
    } else {
      const { yaw, pitch, zoom } = headOrbit(getEye());
      const wide = MathUtils.lerp(1, WIDE, strength.current);
      // Set on the matrix, not camera.fov, which CameraDirector animates.
      camera.projectionMatrix.elements[0] *= wide;
      camera.projectionMatrix.elements[5] *= wide;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      arm.copy(camera.position).sub(centre);
      right.crossVectors(UP, arm).normalize();
      holder.quaternion.setFromAxisAngle(UP, yaw * strength.current);
      holder.quaternion.multiply(tilt.setFromAxisAngle(right, -pitch * strength.current));
      // Turn about the centre, then slide along the view for leaning in.
      holder.position.copy(centre).applyQuaternion(holder.quaternion).negate().add(centre);
      holder.position.addScaledVector(arm.applyQuaternion(holder.quaternion), MathUtils.lerp(1, zoom, strength.current) * wide - 1);
    }
    holder.updateMatrixWorld(true);
  });

  return (
    <>
      <group ref={rig} />
      {on && mode === "hero" && (
        // If either fails to download, 3D carries on without it.
        <>
          <SceneBoundary onError={() => {}}>
            <Suspense fallback={null}>
              <Room strength={strength} />
            </Suspense>
          </SceneBoundary>
          <SceneBoundary onError={() => {}}>
            <Suspense fallback={null}>
              <LensBlur strength={strength} />
            </Suspense>
          </SceneBoundary>
        </>
      )}
    </>
  );
}
