# View in 3D, Stage 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Executed natively in-session.

**Goal:** Mouse-driven window perspective on the hero desk and project cards, switched on from the header, so the pop-out strength can be tuned before the camera is added.

**Architecture:** One store owns the eye position in CSS pixels relative to the screen centre. It runs a frame loop only while the eye is moving. Page layers and the desk camera both read that eye.

**Tech Stack:** Next.js 14, React 18, three 0.172, R3F 8, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-21-head-tracked-3d-design.md`

## Global Constraints

- No new dependencies in this stage. Nothing pushed; `main` deploys.
- 3D off must look exactly like today. Hidden on phones, coarse pointers and reduced motion.
- Depth never goes on an element GSAP animates (it resets `translate` and `scale`).

## Changes from the spec

- Movement is written to visible layers directly, not through root CSS variables, to avoid a full-page style recalculation each frame.
- The header link ships here in mouse mode; stage 2 attaches the camera.

## Review Focus

1. Clicking the desk while 3D is on: the ray must follow the skewed projection. `HeadPerspective` overrides the event ray.
2. Turning 3D off mid-movement: layers return to their exact original styles.
3. Changing page with 3D on: new layers are picked up, old ones released.
4. Entering the overhead desk view with 3D on: perspective eases to neutral.
5. Reduced motion switched on while 3D is active: 3D turns off.

## Tasks

- [x] **1. Projection maths** `components/depth/lib/projection.mjs` + test.
  - `layerShift(eye, z) -> { x, y, scale }` (written by Claude at Shiv's request)
  - `pointerToEye(clientX, clientY, width, height) -> eye`
  - `windowShear(ox, oy, k, d) -> number[16]`, row-major
- [x] **2. Store** `components/depth/depthStore.ts`: `toggleDepth()`, `setEyeTarget(eye)`, `getEye()`, `onEye(fn)`, `useDepthMode()`.
- [x] **3. Page layers** `components/depth/DepthLayers.tsx`, mounted in `_app.tsx`; reads `[data-depth]`.
- [x] **4. Header link** `components/depth/ViewIn3D.tsx` beside Contact.
- [x] **5. Project cards** break their frame in 3D: clipped backdrop, unclipped screens, shadow left on the card.
- [x] **6. Desk** `components/canvas/desk/HeadPerspective.jsx` and the hero frame.
- [ ] **7. Verify** tests, types, lint, build, then on/off screenshots and desk clicks in a browser.
