# Head-tracked 3D mode: design

Date: 2026-12-21
Status: approved by Shiv 2026-12-21

> **Superseded for the desk (same day):** the off-axis projection and the hero frame were removed because the desk looked stretched. The camera now orbits the desk in a real 3D room with lens blur. See `DECISIONS.md`.

## Intent

A visitor clicks a small "View in 3D" link beside Contact, allows the camera, and the whole site gains depth that follows their eyes. Elements must look like they are **popping out of the screen**, not just drifting in a parallax.

### Said vs assumed

- Said by Shiv: opt-in link in the header next to Contact, small font; camera permission after the click; depth on all elements, driven by eye tracking; a complete system where elements look like they pop out of the screen. Picked approach A.
- Assumed: link wording; desktop first; mouse fallback; exact depths; the hero frame.

### Goals

- Pop-out is obvious within two seconds of moving your head.
- 60 fps on a recent laptop. Nothing extra downloads until the click.
- With 3D off, the site looks and behaves exactly as it does today.

### Non-goals

- Gaze tracking (where you look), phones, stereo or glasses, rebuilding pages in WebGL.

### Anti-goals

- A camera prompt on page load. Video leaving the device. Swimming or jittery text. Broken scrolling.

## Approaches

- **A. Depth layers plus true perspective in the desk scene (picked).** Keeps layout, scrolling and SEO. Flat elements move and scale in depth but do not gain sides.
- **B. One CSS 3D space for the page.** Purer geometry, but `overflow: hidden` flattens it and transformed ancestors break fixed and sticky elements.
- **C. Everything in WebGL.** Strongest effect, but a full rewrite that costs accessibility, SEO and load time.

## What makes it pop

1. **Window perspective.** The screen is a pane at z = 0 with the eye at `(ex, ey, ez)`. A point `p` at depth `z` is drawn at `p + (p - e) * z / (ez - z)`. Positive z is in front of the glass. Front layers therefore move against the head, back layers move with it, and front layers grow as you lean in.
2. **Breaking the frame.** An object only reads as in front of the screen if it overlaps an edge that contains everything else. Each project card keeps its background art clipped inside its border while the phones and screens extend past it. The hero gets a thin frame drawn behind the desk canvas, which the front of the desk overlaps.
3. **Detached shadows.** The shadow stays near the card surface while the object lifts away, so the gap between them shows height.

## Parts

### Tracker

- `getUserMedia` at 640x480 from the front camera, then MediaPipe Face Detector (`@mediapipe/tasks-vision`, BlazeFace short range, 230 KB model). Runtime and model are self-hosted and loaded only after the click.
- The midpoint between the eyes gives x and y. Eye spacing gives distance.
- A One Euro filter smooths the signal: steady when still, quick when moving.
- Face lost: ease back to centre. Several faces: follow the largest.
- Pauses when the tab is hidden. Stops all camera tracks on exit.

### Head store

- One module holds the current eye position and the state: `off`, `starting`, `camera`, `pointer`.
- Once per frame it writes CSS variables on the root element and notifies the desk scene. React does not re-render.
- Mounted in `_app.tsx`, so 3D stays on between pages. It is not remembered across visits.

### Page layers

- Elements opt in with a depth attribute. Movement uses the CSS `translate` and `scale` properties, separate from the `transform` used by hover effects.
- GSAP resets those properties on elements it animates, so depth goes on inner layers, never on an element GSAP targets.
- Styles apply only while 3D is on.
- Starting depths: background art far behind; section surfaces at the glass; body text nearly at the glass; headings slightly in front; images and mockups in front; project phones and screens furthest out.
- Within a phone group, the middle phone sits further forward than the outer two.

### Desk scene

- An off-axis projection combined with the eye offset, applied through the projection matrix so `CameraDirector` and `OrbitControls` keep ownership of the camera position.
- The glass plane passes through the desk, so its front half comes out and the monitors sit behind.
- Requests a frame only when the eye has moved. Eases to neutral in the overhead desk, diary and camera views, so those interactions stay accurate.

### Header control

- "View in 3D" beside Contact, same style, smaller type. Becomes "Starting..." and then "Exit 3D".
- Before the browser prompt, one line says: "Uses your camera to follow your eyes. Video never leaves your device."
- Camera denied, missing or failing: the mouse drives the same system and a short message says so.
- Hidden on phones, touch-only devices and for visitors who ask for reduced motion.

## Testing

- Unit tests with the repo's `node --test` setup: the projection maths (zero depth never moves, front and back move in opposite directions, leaning in enlarges the front), the filter, face selection and state changes.
- Browser checks: permission allowed and denied, scrolling through the stacked cards, page changes, exit turns the camera light off, 3D off matches today's screenshots.
- Shiv tests the real feel with a webcam. That cannot be judged from screenshots.

## Build order

1. Projection maths and mouse-driven depth on the hero and project cards. Stop here and tune the pop with Shiv.
2. Camera tracking and the header control.
3. Remaining sections and pages.

Shiv writes the core projection function; Claude reviews it.

Work happens on a local branch. Pushing `main` deploys the live site, so nothing is pushed until Shiv says so.
