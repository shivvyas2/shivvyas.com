import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal, useFrame, useThree } from "@react-three/fiber";
import { PlaneGeometry } from "three";
import { handwriting } from "../DeskAffordances";
import { gsap } from "@/libs/gsap";
import { dispatchDesk, useDesk } from "../useDesk";
import { PAGE } from "../lib/pageCurl.mjs";
import { springStep } from "../lib/deskMath.mjs";
import { openChoreography } from "../lib/diaryChoreography.mjs";
import { PAGES } from "../lib/diaryPages.mjs";
import { drawBlankPage, drawPage, loadDiaryFont } from "./diaryTextures";
import { makeLeafMaterial } from "./leafMaterial";
import { useHoverLift } from "./useHoverLift";
import HitProxy from "./HitProxy";

const SPINE = [-0.3, 0.086, 0];
const COVER_OPEN = Math.PI;
const STACK = 0.0025;
// S (static left, shows PAGES[0] on its back), turnable leaves L0..Ln, and
// R (static right, last page on its front). Leaf j carries pages 2j+1 / 2j+2.
const TURNABLE = PAGES.length / 2 - 1;
const LEAVES = [
  { front: null, back: 0, fixedTurn: 1 },
  ...Array.from({ length: TURNABLE }, (_, index) => ({ front: 2 * index + 1, back: 2 * index + 2, index })),
  { front: PAGES.length - 1, back: null, fixedTurn: 0 },
];
const FLIGHT = 1.6; // CameraDirector flight from the desk down to the book
const OPEN = openChoreography(FLIGHT);
const idleFrame = () =>
  new Promise((resolve) =>
    window.requestIdleCallback ? window.requestIdleCallback(resolve, { timeout: 120 }) : setTimeout(resolve, 16),
  );

const restTurns = () => Object.fromEntries(LEAVES.map((leaf, k) => [k, leaf.fixedTurn ?? 0]));

export default function Diary3D({ nodes, isMobile }) {
  const diary = nodes.Interactive_Diary;
  const cover = nodes.Interactive_Diary_Cover;
  const mode = useDesk((s) => s.mode);
  const spread = useDesk((s) => s.spread);
  const open = mode === "diary";
  const invalidate = useThree((s) => s.invalidate);
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);
  const scene = useThree((s) => s.scene);
  const hover = useHoverLift(diary, { enabled: mode === "desk", cursor: "pointer", lift: 0.02 });
  const peek = useRef({ value: 0, velocity: 0 });
  const [leaves, setLeaves] = useState(null);
  const group = useRef(null);
  const anim = useRef({ cover: 0, turns: LEAVES.map((l) => l.fixedTurn ?? 0), ink: PAGES.map(() => 0) });
  const geometry = useMemo(
    () =>
      new PlaneGeometry(PAGE.width, PAGE.depth, PAGE.segments, 1)
        .translate(PAGE.width / 2, 0, 0)
        .rotateX(-Math.PI / 2),
    [],
  );

  const sync = useRef(() => {});
  // Lift the cover at the hinge as a hand approaches. Hand off to the
  // full opening animation at its current angle without snapping shut.
  useFrame((_, delta) => {
    if (open || anim.current.cover > 0) return;
    const target = hover.hovered.current ? 0.43 : 0;
    peek.current = springStep(peek.current, target, delta, { stiffness: 160, damping: 21 });
    cover.rotation.z = peek.current.value;
    if (Math.abs(peek.current.value - target) > 0.001) invalidate();
  });
  sync.current = () => {
    const a = anim.current;
    cover.rotation.z = a.cover;
    leaves?.forEach((material, k) => {
      const leaf = LEAVES[k];
      const u = material.userData.uniforms;
      // Leaf 0 is the first page, glued inside the front cover: it swings
      // open with the cover instead of appearing on the left ahead of it.
      const turn = k === 0 ? a.cover / COVER_OPEN : a.turns[k];
      const right = leaf.index === undefined ? 0 : (TURNABLE - leaf.index) * STACK;
      const left = leaf.index === undefined ? 0 : (leaf.index + 1) * STACK;
      u.uTurn.value = turn;
      u.uLift.value = right + (left - right) * turn;
      u.uInkFront.value = leaf.front === null ? 1 : a.ink[leaf.front];
      u.uInkBack.value = leaf.back === null ? 1 : a.ink[leaf.back];
    });
    if (group.current) group.current.visible = Boolean(leaves) && a.cover > 0.05;
    invalidate();
  };

  // Prepare the pages as soon as the desk is open (not on click): paint one
  // page per idle frame and upload each texture to the GPU ahead of time, so
  // opening the diary never stalls mid-animation.
  const prepare = mode === "desk" || open;
  useEffect(() => {
    if (!prepare || leaves) return;
    let cancelled = false;
      const family = handwriting.style.fontFamily;
    (async () => {
      await loadDiaryFont(family);
      const pages = [];
      for (let i = 0; i < PAGES.length; i++) {
        await idleFrame();
        if (cancelled) return;
        pages.push(drawPage(PAGES[i], i, family, isMobile));
      }
      const blank = drawBlankPage(isMobile);
      const materials = LEAVES.map((leaf) =>
        makeLeafMaterial(
          leaf.front === null ? blank : pages[leaf.front],
          leaf.back === null ? blank : pages[leaf.back],
        ),
      );
      // The cover page turns rigidly with the cover (no paper curl).
      materials[0].userData.uniforms.uBend.value = 0;
      const textures = new Set(
        materials.flatMap((material) => {
          const u = material.userData.uniforms;
          return [u.uFront.value, u.uBack.value, u.uMaskFront.value, u.uMaskBack.value];
        }),
      );
      for (const texture of textures) {
        await idleFrame();
        if (cancelled) return;
        gl.initTexture(texture);
      }
      if (!cancelled) setLeaves(materials);
    })();
    return () => {
      cancelled = true;
    };
  }, [prepare, leaves, isMobile, gl]);

  // Compile the page shader in the background once the leaves exist.
  useEffect(() => {
    const pages = group.current;
    if (!leaves || !pages) return;
    pages.visible = true;
    const settle = () => {
      pages.visible = anim.current.cover > 0.05;
      invalidate();
    };
    gl.compileAsync(pages, camera, scene).then(settle, settle);
    settle();
  }, [leaves, gl, camera, scene, invalidate]);

  useEffect(
    () => () => {
      leaves?.forEach((material) => {
        const u = material.userData.uniforms;
        [u.uFront, u.uBack, u.uMaskFront, u.uMaskBack].forEach((t) => t.value.dispose());
        material.dispose();
      });
    },
    [leaves],
  );
  useEffect(() => () => geometry.dispose(), [geometry]);

  // One continuous move per open/close: the cover lifts while the camera
  // descends and lands as it settles; closing settles the pages first. Depends
  // on `open` only, so the move is never restarted mid-way.
  useEffect(() => {
    const a = anim.current;
    const timeline = gsap.timeline({ onUpdate: () => sync.current() });
    if (open) {
      a.cover = peek.current.value;
      peek.current = { value: 0, velocity: 0 };
      // Lift, fall open past flat by a hair, and settle: a heavy cover landing.
      timeline
        .to(a, {
          cover: COVER_OPEN + 0.035,
          duration: OPEN.coverDuration * 0.82,
          ease: "power2.inOut",
          delay: OPEN.coverStart,
        })
        .to(a, { cover: COVER_OPEN, duration: OPEN.coverDuration * 0.18, ease: "power1.out" });
    } else {
      timeline
        .to(a.turns, { ...restTurns(), duration: 0.5, ease: "power2.inOut" })
        .to(a, { cover: 0, duration: 0.8, ease: "power2.inOut" });
    }
    return () => timeline.kill();
  }, [open]);

  // Turn to the current spread, then ink in its sketches once.
  useEffect(() => {
    if (!open || !leaves) return;
    const a = anim.current;
    const targets = Object.fromEntries(
      LEAVES.map((leaf, k) => [k, leaf.fixedTurn ?? (leaf.index < spread ? 1 : 0)]),
    );
    const turn = gsap.to(a.turns, {
      ...targets,
      duration: 0.8,
      ease: "power2.inOut",
      onUpdate: () => sync.current(),
    });
    const ink = gsap.to(a.ink, {
      [spread * 2]: 1,
      [spread * 2 + 1]: 1,
      duration: 1.2,
      ease: "none",
      delay: a.cover < COVER_OPEN - 0.01 ? OPEN.inkStart : 0.5,
      onUpdate: () => sync.current(),
    });
    return () => {
      turn.kill();
      ink.kill();
    };
  }, [open, spread, leaves]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event) => {
      if (event.key === "ArrowRight") dispatchDesk({ type: "nextPage" });
      if (event.key === "ArrowLeft") dispatchDesk({ type: "prevPage" });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const page = (type, available) => ({
    onPointerOver: () => { gl.domElement.style.cursor = available ? "pointer" : ""; },
    onPointerOut: () => { gl.domElement.style.cursor = ""; },
    onClick: (event) => {
      event.stopPropagation();
      if (available) dispatchDesk({ type });
    },
  });

  return (
    <>
      {mode === "desk" && (
        <HitProxy
          node={diary}
          {...hover}
          hovered={undefined}
          onClick={(event) => {
            event.stopPropagation();
            dispatchDesk({ type: "openDiary" });
          }}
        />
      )}
      {createPortal(
        <group ref={group} position={SPINE} visible={false}>
          {leaves?.map((material, k) => (
            <mesh key={k} geometry={geometry} material={material} frustumCulled={false} receiveShadow />
          ))}
          {open && (
            <>
              <mesh position={[-PAGE.width / 2, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]} visible={false} {...page("prevPage", isMobile || spread > 0)}>
                <planeGeometry args={[PAGE.width, PAGE.depth]} />
              </mesh>
              <mesh position={[PAGE.width / 2, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]} visible={false} {...page("nextPage", isMobile || spread < TURNABLE)}>
                <planeGeometry args={[PAGE.width, PAGE.depth]} />
              </mesh>
            </>
          )}
        </group>,
        diary,
      )}
    </>
  );
}
