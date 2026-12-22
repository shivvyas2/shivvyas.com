import type { Eye } from "./depthStore";
import { createHeadPose, createOneEuro, measureHead, pickFace } from "./lib/headPose.mjs";

type Handlers = {
  /** Null once the face has been out of view for a moment. */
  onHead: (eye: Eye | null) => void;
  /** The eyes in the frame, 0 to 1, for the preview. */
  onEyes: (eyes: Array<{ x: number; y: number }>) => void;
  onError: (error: Error) => void;
};

const LOST_MS = 700;

/**
 * Follows the visitor's eyes with the webcam. Frames are read on the device and
 * never stored or sent. Returns a function that turns the camera off.
 */
export function startHeadTracker(video: HTMLVideoElement, { onHead, onEyes, onError }: Handlers) {
  let stopped = false;
  let frame = 0;
  let stream: MediaStream | null = null;
  let detector: { close: () => void } | null = null;

  const stop = () => {
    stopped = true;
    cancelAnimationFrame(frame);
    stream?.getTracks().forEach((track) => track.stop());
    video.srcObject = null;
    detector?.close();
    stream = null;
    detector = null;
  };

  const run = async () => {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("No camera support");
    stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 60 }, facingMode: "user" },
      audio: false,
    });
    if (stopped) return stop();
    stream.getVideoTracks()[0].addEventListener("ended", () => {
      if (!stopped) onError(new Error("Camera disconnected"));
    });
    video.srcObject = stream;
    await video.play();

    const { FaceDetector, FilesetResolver } = await import("@mediapipe/tasks-vision");
    const engine = await FilesetResolver.forVisionTasks("/mediapipe/wasm");
    const faces = await FaceDetector.createFromOptions(engine, {
      baseOptions: { modelAssetPath: "/mediapipe/blaze_face_short_range.tflite", delegate: "GPU" },
      runningMode: "VIDEO",
      minDetectionConfidence: 0.5,
    });
    detector = faces;
    if (stopped) return stop();

    const pose = createHeadPose();
    const smooth = { x: createOneEuro(), y: createOneEuro(), z: createOneEuro() };
    let lastFrame = -1;
    let lastSeen = performance.now();
    let lost = false;

    const detect = () => {
      if (stopped) return;
      frame = requestAnimationFrame(detect);
      if (video.readyState < 2 || video.currentTime === lastFrame) return;
      lastFrame = video.currentTime;
      const now = performance.now();
      try {
        const keypoints = pickFace(faces.detectForVideo(video, now).detections)?.keypoints;
        const head = measureHead(keypoints, video.videoWidth / video.videoHeight);
        if (!head) {
          if (!lost && now - lastSeen > LOST_MS) {
            lost = true;
            onEyes([]);
            onHead(null);
          }
          return;
        }
        const dt = Math.min((now - lastSeen) / 1000, 0.1);
        lastSeen = now;
        lost = false;
        const raw = pose(head);
        onEyes([keypoints[0], keypoints[1]]);
        onHead({ x: smooth.x(raw.x, dt), y: smooth.y(raw.y, dt), z: smooth.z(raw.z, dt) });
      } catch (error) {
        onError(error as Error);
      }
    };
    detect();
  };

  run().catch((error) => {
    if (!stopped) onError(error);
  });
  return stop;
}
