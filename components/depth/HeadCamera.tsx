import { useEffect, useRef, useState } from "react";
import { setDepthMode, setEyeTarget, useDepthMode } from "./depthStore";
import { startHeadTracker } from "./headTracker";
import { NEUTRAL_EYE } from "./lib/projection.mjs";
import styles from "./HeadCamera.module.scss";

const PRIVACY = "Uses your camera to follow your eyes. Video never leaves your device.";
const FOLLOWING = "Following your eyes. Move your head, or lean in.";

function failure(error: Error) {
  if (error.name === "NotAllowedError") return "Camera is blocked, so your mouse moves the view instead.";
  if (error.name === "NotFoundError") return "No camera found, so your mouse moves the view instead.";
  return "Eye tracking couldn't start, so your mouse moves the view instead.";
}

/** Owns the webcam while 3D is on, and shows what it is following. */
export default function HeadCamera() {
  const mode = useDepthMode();
  const tracking = mode === "starting" || mode === "camera";
  const videoRef = useRef<HTMLVideoElement>(null);
  const dotsRef = useRef<HTMLDivElement>(null);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const video = videoRef.current;
    if (!tracking || !video) return;
    setMessage(PRIVACY);
    let seen: boolean | null = null;
    const stop = startHeadTracker(video, {
      onHead: (eye) => {
        setDepthMode("camera");
        setEyeTarget(eye ?? { ...NEUTRAL_EYE });
        if (seen === Boolean(eye)) return;
        seen = Boolean(eye);
        setMessage(eye ? FOLLOWING : "Can't see your face. Check the lighting.");
      },
      onEyes: (eyes) => {
        Array.from(dotsRef.current?.children ?? []).forEach((dot, index) => {
          const { style } = dot as HTMLElement;
          const eye = eyes[index];
          style.opacity = eye ? "1" : "0";
          if (!eye) return;
          style.left = `${eye.x * 100}%`;
          style.top = `${eye.y * 100}%`;
        });
      },
      onError: (error) => {
        setMessage(failure(error));
        setDepthMode("pointer");
      },
    });
    return stop;
  }, [tracking]);

  useEffect(() => {
    // Leave just the preview once the visitor has had time to read this. A
    // lost face stays on screen until it is found again.
    if (mode !== "pointer" && message !== FOLLOWING) return;
    const timer = setTimeout(() => setMessage(""), 6000);
    return () => clearTimeout(timer);
  }, [mode, message]);

  if (mode === "off") return null;
  return (
    <aside className={styles.panel} aria-label="3D view">
      <div className={styles.preview} hidden={!tracking}>
        <video ref={videoRef} muted playsInline aria-hidden="true" />
        <div ref={dotsRef} className={styles.dots} aria-hidden="true">
          <span />
          <span />
        </div>
      </div>
      <p role="status">{message}</p>
    </aside>
  );
}
