# Shiv Vyas studio desk

`scene.glb` is the active homepage model. It was rebuilt as original 3D geometry from Shiv's desk reference, keeping the same asset entry point.

The scene contains two differently sized monitors, an open laptop, a mechanical keyboard, a trackpad, an ergonomic mouse, a cream mug, a wooden desktop and tan mat, red/black audio interfaces, a small round speaker, books, a phone, an articulated microphone arm with a pop filter, Shiv's Sony mirrorless camera with a Tamron 70-300 telephoto (`Interactive_Camera`), and the mint cat bottle. The bottle mesh is merged in at build time from the archived alternative desk (`ideas/shiv-desk-hero/models/shiv-desk.glb`).

## Runtime asset

`scene.glb` is a meshopt-compressed scene with no embedded textures. The left monitor shows Shiv's Manhattan photograph, the right runs Xcode with Life OS, and the laptop replays the site build. The screen textures are drawn by `components/canvas/desk/interactions/monitorScreens.js`. The walnut, stitched mat, etched glass and woven microphone grille get their finishes from `components/canvas/desk/surfaces.js`.

Static parts are merged by material. The mouse, keyboard, camera, boom arm and diary have separate `Interactive_*` nodes for animation. The 68 keycaps are instanced at runtime from `components/canvas/desk/lib/keyboardLayout.mjs`. The active asset is about 460 KB and lighting is generated locally.

The mouse shell is lofted from cross sections that also locate the button seams, thumb shelf and wheel. The camera includes the reversed telephoto hood, recessed front element, knurled dials and shutter. The markings, grip texture and optical coatings use the original material names and UVs after compression. The LCD and camera controls share their positions with `components/canvas/desk/lib/cameraContent.mjs`.

## Regenerate

Run `npm run generate-desk` from the repository root. The source is `scripts/model/build-desk.mjs`, using the project's pinned Three.js version and GLTFExporter. The builder writes a temporary glTF, then compresses it with gltf-transform (dedup, prune, meshopt) into `scene.glb`, which is committed so normal builds do not need to regenerate the model.

The camera fits the model below the intro. Desktop visitors can drag to rotate the desk or click it to enter the overhead view. The focused scene also accepts Enter or Space. Click outside or press Escape to go back. Phones use smaller screen textures and retain normal page scrolling. The intro waits for the model download while shaders compile asynchronously.

## Retired wallpaper

The monitors no longer use `scripts/model/assets/manhattan-dusk.jpg`; it is kept for reference.

Generated with the imagegen skill. Prompt: a flat, edge-to-edge photographic aerial view across Midtown Manhattan, with the Empire State Building as a focal point, dense architectural detail, and golden-hour light fading into charcoal blue. Warm ember-orange facades complement the website. No device frame, UI, text, or watermark. Exported as a 1280px-wide JPEG for the 3D texture.

The previous third-party Gaming Desktop PC model and its textures were removed on 2026-09-30; see git history before that date for provenance.
