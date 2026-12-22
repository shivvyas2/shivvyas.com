import { toggleDepth, useDepthMode } from "./depthStore";

export default function ViewIn3D({ className }: { className: string }) {
  const mode = useDepthMode();
  return (
    <button type="button" className={className} onClick={toggleDepth}>
      {mode === "off" ? "View in 3D" : "Exit 3D"}
    </button>
  );
}
