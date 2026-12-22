# Decisions

## 2026-12-21: "View in 3D"

**What changed.** A header link turns the site into a window you look through. Layers in front of the screen move against your head, layers behind move with it, and project screens break out of their cards.

**How it works.** One store holds the eye position. For page elements, similar triangles give the shift: `-eye * z / (eyeDistance - z)`. For the desk, the camera sits on a rig that turns around the desk as your head moves, inside a 3D copy of my own room with lens blur and a wider lens. The city lights outside its window blur by the real lens formula.

**Eye tracking.** After the click, MediaPipe's face detector finds the eyes in the browser; no video leaves the device. The first ten frames set your resting position, the size of your face gives distance, and a One Euro filter removes jitter when you are still without adding lag when you move. If the camera is blocked, the mouse drives the same maths.

**The room.** I modelled it from a photo and baked the lighting in Blender: a path tracer works out the soft bounced light once and saves it into textures, so the browser only draws images. The desk wood and mat come from close-up photos. The objects on the desk are still lit live, by lights placed to match the baked ones. The alternative was live lights and shadows, which cost more every frame and cannot show bounced light well. The tradeoff is that baked light is fixed: moving the lamp means baking again, and the shadows do not follow the desk when it is raised. I changed the real room where it helped: a full-width glass wall above a low sill, with a generated skyline, no chair, warmer light. The clear shelf panels are baked as solid, then drawn see-through in the browser, because a texture cannot hold what is behind it. Books facing forward use first-edition covers that are in the public domain, since modern covers are copyrighted.

**Why.** The desk was already real 3D and the cards already had separate layers, so depth needed no new art. The eye position stays outside React and only visible layers are updated, so moving never causes a re-render.

**Alternatives.** One CSS 3D space for the page: `overflow: hidden` flattens it and it risks breaking the fixed header and sticky cards. Rebuilding everything in WebGL: strongest effect, but it costs SEO, accessibility and load time.

**Tradeoffs.** Head movement is exaggerated 1.7 times and levels off at the extremes, so it is not physically exact but never throws text off the page. The detector is about 14 MB uncompressed, so it loads only after the click. Flat elements move and scale but have no sides. It works for one viewer at a time. It is desktop only and off for reduced motion. Lens blur needs extra rendering passes, so that code loads only in 3D mode.

**What I changed my mind about.** I first skewed the desk's projection so the screen acted like a window. That is only correct from one exact viewing position, so the desk looked stretched. Moving a real camera around the model keeps its proportions from any seat.

**Follow-up: parts that float out of a picture.** The PrepBoard cover is one flat image, so its three countdown cards could only move with it. A script (`scripts/covers/prepboard-layers.mjs`) cuts them into their own images and paints out what was behind them; in 3D the cleaned picture and the cards sit at different depths and share one growing point, so they line up from straight ahead. Rebuilding the scene in 3D would allow bigger moves, but the source was gone and this keeps the artwork exact. The tradeoff is that the area behind the cards is a plausible fill, not the real screen.

**A bug worth remembering.** I only updated layers that were on screen, and watched each layer itself. A layer could slide itself off screen, stop being updated, and never return. Now I watch its parent, which does not move.
