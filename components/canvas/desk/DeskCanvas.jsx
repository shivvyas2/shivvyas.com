import { Suspense, lazy, useEffect, useState } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { Environment, Lightformer, OrbitControls, useProgress } from "@react-three/drei";
import DeskModel from "./DeskModel";
import { dispatchDesk, useDesk } from "./useDesk";
import { heroLook } from "./CameraDirector";
import HeadRig from "./HeadRig";

const DeskInteractions = lazy(() => import("./interactions"));
const prefetchInteractions = () => import("./interactions");
const MOBILE = "(max-width: 600px), (pointer: coarse)";

// Compiles every shader without blocking the main thread (KHR_parallel_shader_compile)
// so the intro can lift as soon as the model is parsed and the hero fades in clean.
function WarmUp({ onWarm }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  useEffect(() => {
    let alive = true;
    const done = () => alive && onWarm?.();
    const task = gl.compileAsync ? gl.compileAsync(scene, camera) : Promise.resolve(gl.compile(scene, camera));
    task.then(done, done);
    return () => {
      alive = false;
    };
  }, [gl, scene, camera, onWarm]);
  return null;
}

function SceneReady({ onReady }) {
  useEffect(() => {
    const frame = requestAnimationFrame(onReady);
    return () => cancelAnimationFrame(frame);
  }, [onReady]);
  return null;
}

function Kick({ deps }) {
  const invalidate = useThree((s) => s.invalidate);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => invalidate(), deps);
  return null;
}

export default function DeskCanvas({ onReady, onProgress, onWarm, active }) {
  const [isMobile, setIsMobile] = useState(() => window.matchMedia(MOBILE).matches);
  const mode = useDesk((s) => s.mode);
  const transitioning = useDesk((s) => s.transitioning);
  const progress = useProgress((s) => s.progress);
  const [interactive, setInteractive] = useState(false);

  useEffect(() => {
    if (mode !== "hero") setInteractive(true);
  }, [mode]);

  useEffect(() => onProgress(progress), [progress, onProgress]);

  // If the canvas goes away (scene error, reduced-motion switch) mid-desk,
  // release the page: never leave scroll locked behind a missing scene.
  useEffect(() => () => dispatchDesk({ type: "reset" }), []);

  useEffect(() => {
    const query = window.matchMedia(MOBILE);
    const update = () => {
      setIsMobile(query.matches);
      dispatchDesk({ type: "setMobile", mobile: query.matches });
    };
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  const orbit = !isMobile && mode === "hero" && !transitioning;

  return (
    <Canvas
      // Off screen the scene never renders, so scrolling the rest of the page
      // doesn't pay for redrawing the desk.
      frameloop={active ? "demand" : "never"}
      // Don't re-measure on scroll: every measure changes the canvas size state
      // and forces a redraw. Pointer events use element-relative offsets anyway.
      resize={{ scroll: false }}
      onPointerMissed={() => dispatchDesk({ type: "escape" })}
      shadows={!isMobile}
      // Phones render at their real pixel density (capped at 2x) so the model stays sharp.
      dpr={isMobile ? [1, 2] : [1, 1.5]}
      camera={{ position: [3.4, 4, 10], fov: 36, near: 0.1, far: 80 }}
      gl={{ powerPreference: isMobile ? "low-power" : "high-performance", antialias: true }}
      style={{ touchAction: mode === "hero" ? "manipulation" : "none" }}
    >
      <Kick deps={[active, mode]} />
      <HeadRig />
      {orbit && (
        <OrbitControls
          makeDefault
          target={heroLook.current ?? undefined}
          enableZoom={false}
          enablePan={false}
          minAzimuthAngle={-0.35}
          maxAzimuthAngle={0.55}
          minPolarAngle={1.02}
          maxPolarAngle={1.43}
          rotateSpeed={0.45}
        />
      )}
      <hemisphereLight intensity={0.9} color="#e0e9ff" groundColor="#79432a" />
      <directionalLight
        position={[-5, 6, 3]}
        intensity={2.65}
        color="#fff2dd"
        castShadow={!isMobile}
        shadow-mapSize={1024}
        shadow-camera-left={-5}
        shadow-camera-right={5}
        shadow-camera-top={5}
        shadow-camera-bottom={-3}
        shadow-normalBias={0.012}
        shadow-bias={-0.00015}
        shadow-camera-far={18}
      />
      <directionalLight position={[4, 2, -5]} intensity={1.65} color="#ffe0c8" />
      <pointLight position={[-2.8, 1.4, -2]} intensity={5} color="#ff6a20" distance={7} />
      <Suspense fallback={null}>
        <Environment resolution={128} frames={1}>
          <Lightformer intensity={1.4} position={[0, 5, 1]} scale={[7, 3, 1]} />
          <Lightformer intensity={3} color="#e1eeff" position={[-5, 2, 2]} scale={[3, 5, 1]} />
          <Lightformer intensity={4} color="#ff985c" position={[4, 1, -3]} scale={[1.4, 5, 1]} />
          <Lightformer intensity={2} position={[2, 2, 5]} scale={[0.8, 4, 1]} />
        </Environment>
        <DeskModel isMobile={isMobile} active={active} onHoverDesk={prefetchInteractions}>
          {(nodes) =>
            interactive && (
              <Suspense fallback={null}>
                <DeskInteractions nodes={nodes} isMobile={isMobile} />
              </Suspense>
            )
          }
        </DeskModel>
        <WarmUp onWarm={onWarm} />
        <SceneReady onReady={onReady} />
      </Suspense>
    </Canvas>
  );
}
