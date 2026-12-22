import { useEffect } from "react";
import { useRouter } from "next/router";
import { getEye, getReveal, onEye, setDepthMode, setEyeTarget, useDepthMode, type Eye } from "./depthStore";
import { layerShift, pointerToEye } from "./lib/projection.mjs";

const AVAILABLE = "(min-width: 841px) and (pointer: fine) and (prefers-reduced-motion: no-preference)";

/**
 * Moves every [data-depth] element for the current eye position. It uses the
 * translate and scale properties, which leave `transform` free for hover
 * effects. Don't put data-depth on an element GSAP animates: GSAP resets both.
 */
export default function DepthLayers() {
  const mode = useDepthMode();
  const on = mode !== "off";
  const { asPath } = useRouter();

  useEffect(() => {
    const query = window.matchMedia(AVAILABLE);
    const update = () => {
      if (!query.matches) setDepthMode("off");
    };
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (mode !== "pointer") return;
    const move = (event: PointerEvent) =>
      setEyeTarget(pointerToEye(event.clientX, event.clientY, window.innerWidth, window.innerHeight));
    window.addEventListener("pointermove", move, { passive: true });
    return () => window.removeEventListener("pointermove", move);
  }, [mode]);

  useEffect(() => {
    if (!on) return;
    const layers = Array.from(document.querySelectorAll<HTMLElement | SVGElement>("[data-depth]"));
    const visible = new Set<HTMLElement | SVGElement>();
    const place = (layer: HTMLElement | SVGElement, eye: Eye) => {
      const z = Number(layer.dataset.depth) * getReveal();
      const { x, y, scale } = layerShift(eye, z);
      layer.style.translate = `${x.toFixed(2)}px ${y.toFixed(2)}px`;
      layer.style.scale = scale.toFixed(4);
      if (!layer.dataset.thickness) return;
      // Where the back face of a solid layer lands, so CSS can draw its sides.
      const back = layerShift(eye, z - Number(layer.dataset.thickness) * getReveal());
      layer.style.setProperty("--side-x", `${((back.x - x) / scale).toFixed(2)}px`);
      layer.style.setProperty("--side-y", `${((back.y - y) / scale).toFixed(2)}px`);
    };
    // Watch each layer's parent, which stays put. A layer watched directly can
    // slide itself off screen, stop being updated, and never come back.
    const byParent = new Map<Element, (HTMLElement | SVGElement)[]>();
    layers.forEach((layer) => {
      const parent = layer.parentElement ?? layer;
      byParent.set(parent, [...(byParent.get(parent) ?? []), layer]);
    });
    const observer = new IntersectionObserver(
      (entries) => {
        for (const { target, isIntersecting } of entries) {
          for (const layer of byParent.get(target) ?? []) {
            if (isIntersecting) {
              visible.add(layer);
              place(layer, getEye());
            } else visible.delete(layer);
          }
        }
      },
      { rootMargin: "25%" },
    );
    byParent.forEach((_, parent) => observer.observe(parent));
    const stop = onEye((eye) => visible.forEach((layer) => place(layer, eye)));
    return () => {
      stop();
      observer.disconnect();
      layers.forEach((layer) => {
        layer.style.translate = "";
        layer.style.scale = "";
        layer.style.removeProperty("--side-x");
        layer.style.removeProperty("--side-y");
      });
    };
  }, [on, asPath]);

  return null;
}
