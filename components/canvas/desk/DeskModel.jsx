import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, useGLTF } from "@react-three/drei";
import { Box3 } from "three";
import CameraDirector from "./CameraDirector";
import Keycaps from "./Keycaps";
import { FixedLegs, LiftingParts, useStandingDesk } from "./StandingDesk";
import { heroFramingBounds } from "./lib/standingDesk.mjs";
import { applyMonitorScreens } from "./interactions/monitorScreens";
import { finishSurfaces } from "./surfaces";
import { dispatchDesk, useDesk } from "./useDesk";
import { springStep } from "./lib/deskMath.mjs";
import { AffordanceContext, DeskEntryCue } from "./DeskAffordances";

import { MODEL_URL } from "./modelUrl";
const DRIFT = 0.0105; // ±0.6°
const DRIFT_PERIOD = 8;

export default function DeskModel({ isMobile, active, onHoverDesk, children }) {
  const { scene, nodes } = useGLTF(MODEL_URL);
  const drift = useRef(null);
  const rim = useRef(null);
  const [hovered, setHovered] = useState(false);
  const hover = useRef({ on: false, spring: { value: 0, velocity: 0 } });
  const mode = useDesk((s) => s.mode);
  const transitioning = useDesk((s) => s.transitioning);
  const drifting = active && mode === "hero";
  const invalidate = useThree((s) => s.invalidate);
  const gl = useThree((s) => s.gl);
  const lift = useRef(null);
  const { display: deskDisplay, controls: deskControls } = useStandingDesk(lift, active && mode === "hero");

  const hoverDesk = (event) => {
    if (isMobile || mode !== "hero" || transitioning) return;
    event?.stopPropagation();
    hover.current.on = true;
    setHovered(true);
    gl.domElement.style.cursor = "zoom-in";
    onHoverDesk?.();
    invalidate();
  };
  const leaveDesk = () => {
    const ownedCursor = hover.current.on;
    hover.current.on = false;
    setHovered(false);
    if (ownedCursor && gl.domElement.style.cursor === "zoom-in") gl.domElement.style.cursor = "";
    invalidate();
  };

  useEffect(() => {
    hover.current.on = false;
    setHovered(false);
    gl.domElement.style.cursor = "";
  }, [mode, isMobile, gl]);

  useEffect(() => {
    scene.traverse((part) => {
      if (part.isMesh) {
        part.castShadow = true;
        part.receiveShadow = true;
      }
    });
  }, [scene]);

  useEffect(() => finishSurfaces(scene), [scene]);

  // Manhattan on the left, Life OS on the right and the build on the laptop.
  const screens = useRef(null);
  useEffect(() => {
    screens.current = applyMonitorScreens(scene, invalidate, isMobile);
    invalidate();
    return () => screens.current?.dispose();
  }, [scene, invalidate, isMobile]);

  // The laptop terminal replays the site build while the desk is on screen.
  useEffect(() => {
    if (!active || mode !== "hero") return undefined;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      if (screens.current?.tick()) invalidate();
    }, 110);
    return () => window.clearInterval(timer);
  }, [active, mode, invalidate]);

  const bounds = useMemo(() => {
    scene.updateWorldMatrix(true, true);
    // Frame the hero with headroom for the keypad-raised desk (see standingDesk.mjs).
    return heroFramingBounds(new Box3().setFromObject(scene));
  }, [scene]);
  const diaryAnchor = nodes.Interactive_Diary;

  useFrame((state, delta) => {
    let busy = false;
    if (drift.current) {
      const target = drifting
        ? Math.sin((state.clock.elapsedTime / DRIFT_PERIOD) * Math.PI * 2) *
          DRIFT
        : 0;
      drift.current.rotation.y +=
        (target - drift.current.rotation.y) * Math.min(1, delta * 4);
      busy = drifting || Math.abs(drift.current.rotation.y) > 1e-4;
    }
    const h = hover.current;
    h.spring = springStep(h.spring, h.on && mode === "hero" ? 1 : 0, delta, {
      stiffness: 60,
      damping: 15.5,
    });
    if (rim.current) rim.current.intensity = h.spring.value * 1.65;
    if (drift.current) drift.current.scale.setScalar(1 + 0.024 * h.spring.value);
    if (busy || Math.abs(h.spring.velocity) > 1e-3) state.invalidate();
  });

  return (
    <AffordanceContext.Provider value={active}>
      <CameraDirector
        bounds={bounds}
        isMobile={isMobile}
        diaryAnchor={diaryAnchor}
      />
      <pointLight
        ref={rim}
        position={[0, 1.2, 2.2]}
        color="#f47734"
        distance={7}
        intensity={0}
      />
      <group ref={drift}>
        <FixedLegs />
        {/* Everything on and under the worktop rises with the standing desk. */}
        <group ref={lift}>
          <primitive object={scene} />
          {/* Bake once in the hero. In desk view the shadow follows moving props. */}
          <ContactShadows
            position={[0, 0.029, 0]}
            scale={[7.12, 3.02]}
            resolution={isMobile ? 256 : 512}
            opacity={0.78}
            blur={1.7}
            far={0.5}
            frames={mode === "hero" ? 1 : Infinity}
          />
          {/* In the hero, the whole setup (monitors, laptop, front lip) opens
              the desk view, not just the flat worktop. */}
          {mode === "hero" && (
            <mesh
              // Front face stops at z = 1.5 so the keypad (z ~1.56) stays clickable.
              position={[0, 1.2, -0.05]}
              visible={false}
              onPointerOver={hoverDesk}
              onPointerOut={leaveDesk}
              onClick={(event) => {
                event.stopPropagation();
                if (event.delta <= 4) dispatchDesk({ type: "enterDesk" });
              }}
            >
              <boxGeometry args={[7.3, 2.9, 3.1]} />
            </mesh>
          )}
          <mesh
            position={[0, 0.02, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
            onPointerOver={hoverDesk}
            onPointerOut={leaveDesk}
            onClick={(event) => {
              if (mode === "hero") {
                event.stopPropagation();
                if (event.delta <= 4) dispatchDesk({ type: "enterDesk" });
              } else if (mode === "diary") {
                event.stopPropagation();
                dispatchDesk({ type: "closeDiary" });
              } else if (mode === "camera") {
                event.stopPropagation();
                dispatchDesk({ type: "closeCamera" });
              }
            }}
          >
            <planeGeometry args={[7.2, 3.15]} />
            <meshBasicMaterial transparent opacity={0} depthWrite={false} />
          </mesh>
          <DeskEntryCue hovered={hovered} />
          {nodes.Interactive_Keyboard && (
            <Keycaps anchor={nodes.Interactive_Keyboard} />
          )}
          {children?.(nodes)}
          <LiftingParts display={deskDisplay} controls={deskControls} buttonsEnabled={!isMobile && (mode === "hero" || mode === "desk")} />
        </group>
      </group>
    </AffordanceContext.Provider>
  );
}
