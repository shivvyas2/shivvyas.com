import { createContext, useContext } from "react";
import { Html } from "@react-three/drei";
import { Caveat } from "next/font/google";
import { useDesk } from "./useDesk";
import styles from "./DeskAffordances.module.scss";

export const handwriting = Caveat({ subsets: ["latin"], weight: ["400", "700"], preload: false, display: "swap" });
export const AffordanceContext = createContext(false);

// Keep the ink attached to the scene while it rotates. Only the 3D objects
// receive pointer events, including when the pointer crosses an annotation.
function Note({ position, className, children }) {
  return (
    <Html position={position} zIndexRange={[3, 1]} wrapperClass={styles.anchor} style={{ pointerEvents: "none" }}>
      <span className={`${handwriting.className} ${styles.note} ${className}`} aria-hidden="true">
        {children}
      </span>
    </Html>
  );
}

export function DeskEntryCue({ hovered }) {
  const active = useContext(AffordanceContext);
  const visible = useDesk((s) => s.mode === "hero" && !s.mobile && !s.transitioning);
  if (!active || !visible) return null;

  return (
    <Note position={[-3.05, 1.29, -0.76]} className={`${styles.entry} ${hovered ? styles.near : ""}`}>
      <span>click to explore</span>
      <svg viewBox="0 0 98 49">
        <path d="M3 5C12 31 46 51 93 28M74 25Q85 26 94 27Q88 35 82 44" />
      </svg>
    </Note>
  );
}

export function ObjectCue({ position, hovered, label, diary = false }) {
  const active = useContext(AffordanceContext);
  const visible = useDesk((s) => s.mode === "desk" && !s.mobile && !s.transitioning);
  if (!active || !visible || (!diary && !hovered)) return null;

  return (
    <Note position={position} className={diary ? styles.diary : styles.caption}>
      {diary && (
        <svg viewBox="0 0 67 42">
          <path d="M62 38Q27 40 6 5M4 20L5 4L21 11" />
        </svg>
      )}
      <span>{label}</span>
    </Note>
  );
}
