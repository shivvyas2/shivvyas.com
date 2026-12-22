# Shiv's room, baked

The room behind the desk in "View in 3D". Blender calculates the light once and saves it into textures, so soft bounced light costs nothing in the browser.

From the repo root, with Blender 4.2:

```sh
mkdir -p scripts/model/room/work
node scripts/model/room/unpack-desk.mjs scripts/model/room/work/desk.glb   # desk, for its shadows
BLENDER=/Applications/Blender.app/Contents/MacOS/Blender
node scripts/model/room/spines.mjs                       # book spines, needs Chrome
$BLENDER -b --factory-startup -P scripts/model/room/city.py   # skyline and its lights
$BLENDER -b -P scripts/model/room/bake.py -- preview     # quick look: work/preview.png ("preview shelf" for the books)
$BLENDER -b -P scripts/model/room/bake.py -- bake 110    # a few minutes
$BLENDER -b --factory-startup -P scripts/model/room/convert.py
cp scripts/model/room/work/{room.glb,{wall,shell,props,spines,top,glass,city}.webp} public/desktop_pc/room/
```

- `wood.jpg` and `mat.jpg` are Shiv's real desk and mat, built by `textures.py` from close-up photos.
- `books.json` lists the books. One with a `cover` faces forward; the rest show a spine drawn here, not a publisher's.
- `covers/` holds first-edition covers and title pages from Wikimedia Commons, marked public domain there: Der Prozess (1925), Ulysses (1922), L'Étranger (1942), Der Steppenwolf (1927), Notes from Underground (1866), Demons (1873). Modern covers are copyrighted, so check the licence before adding one.
- Positions use the desk model's units: 1 unit is about 21 cm, and the floor is at y = -3.4.
- `components/canvas/desk/Room.jsx` shows it. If a light moves in `bake.py`, move its match there too.
