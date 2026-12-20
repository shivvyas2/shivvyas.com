import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { FontLoader } from "three/addons/loaders/FontLoader.js";
import {
  mergeGeometries,
  mergeVertices,
} from "three/addons/utils/BufferGeometryUtils.js";
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { NodeIO, getBounds } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, meshopt, mergeDocuments, prune, unpartition } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";

// Rebuild the ACTIVE desk asset from Shiv's reference setup. Units are metres
// scaled for the hero. Static geometry is merged by material; interactive groups keep their own nodes.
const destination = fileURLToPath(
  new URL("../../public/desktop_pc/", import.meta.url),
);
const scene = new THREE.Scene();
scene.name = "Shiv Vyas — coding and music studio";
const material = (name, color, roughness = 0.5, metalness = 0) => {
  const value = new THREE.MeshStandardMaterial({ color, roughness, metalness });
  value.name = name;
  return value;
};
const mats = {
  walnut: material("Warm walnut desktop", "#694129", 0.48),
  edge: material("Walnut end grain", "#422b20", 0.56),
  leather: material("Cognac desk mat", "#a77d4d", 0.92),
  graphite: material("Anodized graphite", "#24272b", 0.34, 0.65),
  black: material("Soft black polymer", "#111316", 0.57),
  silver: material("Brushed silver aluminum", "#aeb4b8", 0.28, 0.78),
  white: material("Warm white accessories", "#d9dad3", 0.32),
  key: material("Slate keycaps", "#50585a", 0.64),
  keyLight: material("Light gray keycaps", "#9caaa9", 0.62),
  legend: material("Key legends", "#c7d0ce", 0.75),
  orange: material("Signature orange accent", "#f44e00", 0.36, 0.18),
  red: material("Audio interface red aluminum", "#b52b3a", 0.32, 0.68),
  cream: material("Cream ceramic", "#d7c491", 0.25),
  coffee: material("Coffee", "#1b100b", 0.2),
  paper: material("Book pages", "#e5ddc5", 0.85),
  teal: material("Book jacket", "#215153", 0.78),
  rubber: material("Rubber cable and cushions", "#0b0d0e", 0.86),
  grille: material("Microphone steel grille", "#85898b", 0.43, 0.72),
  screen: material("Laptop display glass", "#0e161e", 0.24),
  lens: material("Lens matte black", "#151618", 0.62, 0.1),
  glass: material("Lens front glass", "#20314a", 0.08, 0.4),
};
const unlit = (name, color) => {
  const value = new THREE.MeshBasicMaterial({ color });
  value.name = name;
  return value;
};
// Both displays share one runtime canvas (see
// components/canvas/desk/interactions/monitorScreens.js); dark until it loads.
mats.wallpaper = unlit("Monitor screens", "#181818");
// A shade off the monitors so dedup keeps the two materials (and names) apart.
mats.laptopScreen = unlit("Laptop screen", "#17191b");
// MacBook keyboard: a flat surface textured at runtime with the real layout
// (components/canvas/desk/interactions/macbookKeyboard.js).
mats.laptopKeys = material("Laptop keyboard", "#111214", 0.55);
mats.laptopAluminum = material("MacBook satin aluminum", "#bec3c9", 0.32, 0.78);
mats.laptopEdge = material("MacBook machined edges", "#d3d7dd", 0.24, 0.82);
mats.trackpadGlass = material("MacBook trackpad glass", "#b3b9c0", 0.44, 0.58);
mats.audioFace = material("Scarlett charcoal faceplate", "#232730", 0.48, 0.24);
mats.audioKnob = material("Audio dial anodized caps", "#3c4149", 0.38, 0.58);
mats.audioInk = material("Audio panel printing", "#c7cbd0", 0.7);
mats.signal = unlit("Scarlett gain halos", "#5bd576");
mats.signalPeak = unlit("Scarlett gain peaks", "#dfc15c");
mats.led = unlit("Warm status LEDs", "#ff8945");
mats.green = unlit("Audio meter green", "#a0c59a");

const geometryCache = new Map();
const rounded = (w, h, d, radius = 0.025) => {
  const key = [w, h, d, radius].join(",");
  if (!geometryCache.has(key))
    geometryCache.set(
      key,
      radius <= 0.003
        ? new THREE.BoxGeometry(w, h, d)
        : new RoundedBoxGeometry(
            w,
            h,
            d,
            w < 0.3 || radius <= 0.01 ? 1 : 2,
            Math.min(radius, w / 2, h / 2, d / 2),
          ),
    );
  return geometryCache.get(key);
};
function mesh(
  name,
  geometry,
  mat,
  position,
  parent = scene,
  rotation = [0, 0, 0],
) {
  const result = new THREE.Mesh(geometry, mat);
  result.name = name;
  result.position.set(...position);
  result.rotation.set(...rotation);
  parent.add(result);
  return result;
}
const box = (
  name,
  size,
  position,
  mat,
  parent = scene,
  radius = 0.02,
  rotation,
) => mesh(name, rounded(...size, radius), mat, position, parent, rotation);
const cylinder = (
  name,
  radius,
  height,
  position,
  mat,
  parent = scene,
  rotation,
) =>
  mesh(
    name,
    new THREE.CylinderGeometry(radius, radius, height, radius < 0.021 ? 8 : radius < 0.065 ? 14 : 24),
    mat,
    position,
    parent,
    rotation,
  );
function group(name, position, rotation = [0, 0, 0], parent = scene) {
  const result = new THREE.Group();
  result.name = name;
  result.position.set(...position);
  result.rotation.set(...rotation);
  parent.add(result);
  return result;
}
// Interactive groups are exported as their own nodes (merged per material
// inside), so the runtime can move them. Everything else is batched statically.
function interactive(object) {
  object.userData.interactive = true;
  return object;
}
// Rounded profiles keep broad corner radii even on very thin metal shells.
// RoundedBoxGeometry clamps its radius to thickness, making laptops boxy.
function panel(name, width, height, depth, radius, position, mat, parent, rotation = [0, 0, 0], bevel = 0.0015) {
  const x = -width / 2, y = -height / 2;
  const shape = new THREE.Shape();
  shape.moveTo(x + radius, y);
  shape.lineTo(x + width - radius, y);
  shape.quadraticCurveTo(x + width, y, x + width, y + radius);
  shape.lineTo(x + width, y + height - radius);
  shape.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  shape.lineTo(x + radius, y + height);
  shape.quadraticCurveTo(x, y + height, x, y + height - radius);
  shape.lineTo(x, y + radius);
  shape.quadraticCurveTo(x, y, x + radius, y);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth, steps: 1, curveSegments: radius < 0.03 ? 2 : 4,
    bevelEnabled: bevel > 0, bevelSegments: 2, bevelSize: bevel, bevelThickness: bevel,
  });
  geometry.translate(0, 0, -depth / 2);
  return mesh(name, geometry, mat, position, parent, rotation);
}
const hardwareFont = new FontLoader().parse(JSON.parse(await readFile(
  new URL("../../node_modules/three/examples/fonts/helvetiker_regular.typeface.json", import.meta.url), "utf8",
)));
function printing(name, text, size, position, mat, parent, rotation = [0, 0, 0]) {
  const geometry = new THREE.ShapeGeometry(hardwareFont.generateShapes(text, size), 3);
  geometry.computeBoundingBox();
  geometry.translate(-(geometry.boundingBox.max.x + geometry.boundingBox.min.x) / 2, 0, 0);
  return mesh(name, geometry, mat, position, parent, rotation);
}
function ring(name, radius, tube, position, mat, parent, arc = Math.PI * 2, angle = 0) {
  return mesh(name, new THREE.TorusGeometry(radius, tube, 4, radius < 0.05 ? 16 : 28, arc), mat, position, parent, [0, 0, angle]);
}
function rod(name, start, end, radius, mat, parent = scene) {
  const a = new THREE.Vector3(...start),
    b = new THREE.Vector3(...end);
  const direction = b.clone().sub(a);
  const result = cylinder(
    name,
    radius,
    direction.length(),
    a.clone().add(b).multiplyScalar(0.5).toArray(),
    mat,
    parent,
  );
  result.quaternion.setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    direction.normalize(),
  );
  return result;
}
function cable(name, points, radius = 0.013, parent = scene) {
  const curve = new THREE.CatmullRomCurve3(
    points.map((p) => new THREE.Vector3(...p)),
  );
  return mesh(
    name,
    new THREE.TubeGeometry(curve, 20, radius, 6, false),
    mats.rubber,
    [0, 0, 0],
    parent,
  );
}

// The worktop has a small eased edge, then a stepped undercut. Cut the
// large corner radii independently of the thickness of each layer.
const horizontal = [-Math.PI / 2, 0, 0];
panel("Solid walnut worktop", 7.094, 2.994, 0.104, 0.105,
  [0, -0.08, 0], mats.walnut, scene, horizontal, 0.028);
panel("Desktop lower edge", 6.994, 2.914, 0.026, 0.084,
  [0, -0.177, 0], mats.edge, scene, horizontal, 0.013);
panel("Cognac desk mat", 5.86, 2.23, 0.018, 0.112,
  [0.12, 0.014, 0.21], mats.leather, scene, horizontal, 0.005);
// Visible mounting rail and short lower frame give the floating worktop depth.
box("Underdesk frame", [5.9, 0.16, 0.13], [0, -0.29, -0.72], mats.black);
for (const x of [-2.77, 2.77]) {
  box(
    "Desk frame bracket",
    [0.19, 0.37, 1.7],
    [x, -0.31, 0],
    mats.graphite,
    scene,
    0.03,
  );
}

function monitor(name, x, y, z, width, height, silver, angle) {
  const root = group(name, [x, y, z], [0, angle, 0]);
  const finish = silver ? mats.silver : mats.graphite;
  panel("Slim monitor housing", width - 0.028, height - 0.028, 0.082, 0.036,
    [0, 0, 0], finish, root, [0, 0, 0], 0.014);
  panel("Inset display border", width - 0.032, height - 0.068, 0.013, 0.03,
    [0, 0.017, 0.061], mats.black, root, [0, 0, 0], 0.004);
  const screenGeometry = new THREE.PlaneGeometry(width - 0.095, height - 0.13);
  // No UVs survive export (the material is untextured); the runtime maps the
  // editor canvas onto these quads from their positions.
  mesh(
    "Monitor screen",
    screenGeometry,
    mats.wallpaper,
    [0, 0.017, 0.073],
    root,
  );
  box(
    "Lower chin",
    [width - 0.066, 0.041, 0.014],
    [0, -height / 2 + 0.029, 0.061],
    finish,
    root,
    0.006,
  );
  box(
    "Monitor status light",
    [0.036, 0.009, 0.006],
    [width / 2 - 0.16, -height / 2 + 0.031, 0.069],
    mats.led,
    root,
    0.002,
  );
  box(
    "Rear VESA bracket",
    [0.31, 0.33, 0.17],
    [0, -0.11, -0.105],
    mats.graphite,
    root,
    0.035,
  );
  // Mount on the rear hinge. The two stands have distinct profiles: a
  // folded aluminum pedestal and a dark telescoping column with a collar.
  const pedestal = group("Stand", [0, -y, 0], [0, 0, 0], root);
  const footWidth = silver ? 0.84 : 0.72;
  panel("Non-slip foot", footWidth - 0.045, 0.55, 0.016, 0.047,
    [0, 0.037, 0.085], mats.rubber, pedestal, horizontal, 0);
  panel("Weighted monitor foot", footWidth, 0.59, 0.027, 0.065,
    [0, 0.063, 0.085], finish, pedestal, horizontal, 0.006);
  if (silver) {
    box("Bent aluminum riser", [0.36, y - 0.17, 0.056],
      [0, y / 2 - 0.016, -0.15], finish, pedestal, 0.016, [0.065, 0, 0]);
  } else {
    cylinder("Monitor column", 0.083, 0.66, [0, 0.4, -0.109], finish, pedestal);
    cylinder("Riser collar", 0.087, 0.048, [0, 0.708, -0.109], mats.black, pedestal);
    cylinder("Inner riser", 0.06, y - 0.8, [0, y / 2 + 0.31, -0.109], mats.grille, pedestal);
  }
  cable(
    "Monitor power cable",
    [
      [0.12, -0.2, -0.13],
      [0.15, -0.65, -0.19],
      [0.21, -y + 0.045, -0.12],
      [0.5, -y + 0.04, 0.05],
    ],
    0.012,
    root,
  );
}
monitor("Left black monitor", -1.61, 1.68, -0.89, 2.76, 1.63, false, 0.08);
monitor("Right silver monitor", 1.37, 1.78, -0.98, 3.01, 1.75, true, -0.055);

// Silver MacBook Pro: a continuous unibody, black keyboard well, broad
// trackpad and narrow display border. Proportions and port arrangement follow
// Apple's product imagery: https://www.apple.com/macbook-pro/specs/.
const laptop = group("Center laptop", [0, 0.066, 0.26]);
panel("Laptop lower shell", 1.65, 1.03, 0.053, 0.065,
  [0, 0.027, 0], mats.laptopAluminum, laptop, horizontal, 0.004);
panel("Laptop underside seam", 1.624, 1.006, 0.002, 0.058,
  [0, 0.001, 0], mats.graphite, laptop, horizontal, 0);
panel("Laptop palm deck", 1.642, 1.022, 0.009, 0.061,
  [0, 0.057, 0], mats.laptopAluminum, laptop, horizontal, 0.002);
// A flush glass insert with its fine machined perimeter, not a raised pad.
panel("Trackpad perimeter", 0.738, 0.358, 0.001, 0.028,
  [0, 0.064, 0.29], mats.graphite, laptop, horizontal, 0);
panel("Glass trackpad", 0.728, 0.348, 0.0015, 0.025,
  [0, 0.065, 0.29], mats.trackpadGlass, laptop, horizontal, 0);
panel("Keyboard recessed well", 1.376, 0.555, 0.002, 0.024,
  [0, 0.0635, -0.178], mats.black, laptop, horizontal, 0);
// Keep a single planar surface and the runtime material name for keyboard UVs.
mesh("MacBook keyboard surface", new THREE.PlaneGeometry(1.36, 0.54),
  mats.laptopKeys, [0, 0.065, -0.178], laptop, horizontal);
// Small perforations read as aluminum speaker grilles at the desk camera scale.
for (const side of [-1, 1]) {
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 32; row++) {
      mesh("Speaker grille perforation", new THREE.CircleGeometry(0.0024, 6),
        mats.graphite, [side * (0.721 + col * 0.014), 0.064, -0.412 + row * 0.015], laptop, horizontal);
    }
  }
  // Side vents, chamfered port rims, and dark inset ports avoid painted slots.
  box("Side ventilation inlet", [0.002, 0.011, 0.22], [side * 0.826, 0.022, -0.32], mats.black, laptop, 0.001);
}
function laptopPort(name, side, z, length, height = 0.017) {
  panel(`${name} rim`, length + 0.008, height + 0.006, 0.001, height / 2,
    [side * 0.827, 0.033, z], mats.laptopEdge, laptop, [0, side * Math.PI / 2, 0], 0);
  panel(name, length, height, 0.002, height / 2 - 0.002,
    [side * 0.8285, 0.033, z], mats.black, laptop, [0, side * Math.PI / 2, 0], 0);
}
laptopPort("MagSafe charging socket", -1, -0.361, 0.069, 0.014);
laptopPort("Thunderbolt socket left rear", -1, -0.24, 0.047);
laptopPort("Thunderbolt socket left front", -1, -0.145, 0.047);
laptopPort("Headphone socket", -1, 0.005, 0.019, 0.019);
laptopPort("HDMI socket", 1, -0.355, 0.073, 0.024);
laptopPort("Thunderbolt socket right", 1, -0.225, 0.047);
laptopPort("SD card slot", 1, -0.06, 0.126, 0.009);
// The finger recess has a dark upper cut and a lighter lower chamfer.
panel("Lid opening recess", 0.25, 0.014, 0.002, 0.006,
  [0, 0.054, 0.515], mats.graphite, laptop, [0, 0, 0], 0);
box("Lid opening lower edge", [0.24, 0.003, 0.004], [0, 0.045, 0.516], mats.laptopEdge, laptop, 0.001);
cylinder("Laptop hinge", 0.025, 1.38, [0, 0.06, -0.46], mats.black, laptop, [0, 0, Math.PI / 2]);
const lid = group("Laptop screen", [0, 0.064, -0.46], [-0.15, 0, 0], laptop);
panel("Display aluminum housing", 1.65, 1.03, 0.022, 0.05,
  [0, 0.516, 0], mats.laptopAluminum, lid, [0, 0, 0], 0.002);
panel("Display black border", 1.62, 1.004, 0.007, 0.04,
  [0, 0.518, 0.016], mats.black, lid, [0, 0, 0], 0);
// The screen stays a four-vertex plane for the runtime editor canvas.
mesh("Laptop editor surface", new THREE.PlaneGeometry(1.566, 0.936),
  mats.laptopScreen, [0, 0.524, 0.0205], lid);
// The notch overlaps the active screen, as on the real display.
panel("Camera notch", 0.18, 0.041, 0.003, 0.009,
  [0, 0.977, 0.023], mats.black, lid, [0, 0, 0], 0);
cylinder("FaceTime camera surround", 0.0057, 0.003,
  [0, 0.981, 0.026], mats.graphite, lid, [Math.PI / 2, 0, 0]);
cylinder("FaceTime camera lens", 0.0033, 0.003,
  [0, 0.981, 0.028], mats.glass, lid, [Math.PI / 2, 0, 0]);

// The laptop ends at z = .775. The rear of the keyboard starts just beyond it.
const keyboard = interactive(group("Interactive_Keyboard", [0.04, 0.052, 1.115], [0.065, 0, 0]));
panel("Aluminum keyboard frame", 1.86, 0.636, 0.054, 0.043,
  [0, 0.032, 0], mats.graphite, keyboard, horizontal, 0.009);
panel("Bead blasted top lip", 1.863, 0.638, 0.006, 0.04,
  [0, 0.07, 0], mats.grille, keyboard, horizontal, 0.002);
panel("Recessed switch plate", 1.831, 0.608, 0.01, 0.026,
  [0, 0.078, 0], mats.rubber, keyboard, horizontal, 0.002);
for (const x of [-0.85, 0.85]) {
  box("Keyboard folding foot", [0.105, 0.039, 0.07], [x, -0.02, -0.238], mats.black, keyboard, 0.004);
}
box("USB-C plug", [0.07, 0.042, 0.09], [-0.76, 0.038, -0.352], mats.black, keyboard, 0.009);
box("Power light", [0.035, 0.006, 0.008], [0.816, 0.06, 0.324], mats.led, keyboard, 0.002);
cable("Keyboard cable", [[-0.72, 0.11, 0.72], [-0.84, 0.142, 0.57],
  [-1.07, 0.052, 0.39], [-0.91, 0.065, 0.04], [-0.82, 0.075, 0.02]]);

// A wedge of satin aluminium, with a narrow polished lip and inset frosted glass.
const pad = group("Magic Trackpad", [-1.48, 0.055, 1.015], [0.048, 0, 0]);
const wedge = panel("Tapered trackpad body", 0.872, 0.61, 0.036, 0.075,
  [0, 0.002, 0], mats.silver, pad, horizontal, 0.007);
const verts = wedge.geometry.attributes.position;
for (let i = 0; i < verts.count; i++) {
  const underside = THREE.MathUtils.clamp((0.018 - verts.getZ(i)) / 0.036, 0, 1);
  verts.setZ(i, verts.getZ(i) - underside * verts.getY(i) * 0.048);
}
wedge.geometry.computeVertexNormals();
panel("Polished trackpad bevel", 0.88, 0.619, 0.002, 0.078,
  [0, 0.027, 0], mats.laptopEdge, pad, horizontal, 0.001);
panel("Trackpad gasket", 0.871, 0.61, 0.003, 0.076,
  [0, 0.03, 0], mats.graphite, pad, horizontal, 0.001);
const frost = material("Etched trackpad glass", "#d5dbdd", 0.27, 0.18);
panel("Trackpad glass", 0.861, 0.6, 0.007, 0.072,
  [0, 0.035, 0], frost, pad, horizontal, 0.003);
panel("Trackpad charging port", 0.056, 0.016, 0.003, 0.008,
  [0, 0, -0.312], mats.black, pad, [0, 0, 0], 0);
box("Power switch", [0.058, 0.015, 0.005], [0.26, 0, -0.312], mats.green, pad, 0.002);
box("Switch slider", [0.035, 0.02, 0.008], [0.274, 0, -0.315], mats.silver, pad, 0.003);

// The mouse has a low, splayed thumb ledge and a high left shoulder. Loft
// sections from the nose (-Z) to the heel (+Z), keeping a common perimeter
// for the foot, split buttons and the rubber return below the thumb wheel.
const half = Math.PI / 2;
const mouse = interactive(group("Interactive_Mouse", [1.395, 0.103, 0.998], [0, 0.245, 0]));
const pearl = material("Pearl mouse shell", "#e4e3dd", 0.42, 0.06);
const grip = material("Mouse soft touch", "#b5b5af", 0.76);
const trim = material("Mouse satin trim", "#908e87", 0.34, 0.45);
const sections = [
  // z, left, shelf width, right, shoulder height, right drop
  [-0.292, -0.046, 0, 0.032, 0.068, 0.01],
  [-0.277, -0.113, 0, 0.102, 0.097, 0.036],
  [-0.22, -0.145, 0.006, 0.134, 0.123, 0.046],
  [-0.145, -0.15, 0.058, 0.145, 0.151, 0.052],
  [-0.062, -0.157, 0.09, 0.152, 0.178, 0.061],
  [0.038, -0.158, 0.095, 0.163, 0.198, 0.077],
  [0.132, -0.162, 0.068, 0.17, 0.176, 0.072],
  [0.216, -0.153, 0.028, 0.154, 0.115, 0.049],
  [0.27, -0.115, 0, 0.12, 0.051, 0.021],
  [0.293, -0.05, 0, 0.047, 0.004, 0.006],
];
const profiles = sections.map(([z, l, flare, r, h, drop]) => {
  const w = r - l;
  const undercut = flare * 0.31;
  const roof = h + 0.052;
  return new THREE.CatmullRomCurve3([
    [l - flare, -0.055], [l - flare * 0.94, -0.035],
    [l + undercut, -0.015], [l + undercut, -0.052 + roof * 0.54],
    [l, -0.052 + roof * 0.76], [l + 0.01 * w, h - roof * 0.087],
    [l + 0.14 * w, h - 0.004], [l + 0.32 * w, h], [l + 0.44 * w, h - 0.09 * drop],
    [l + w * 0.72, h - drop * 0.43], [r - w * 0.047, h - drop],
    [r, h - drop - roof * 0.19], [r + 0.004, -0.019], [r - 0.004, -0.055],
  ].map(([x, y]) => new THREE.Vector3(x, y, z)), false, "catmullrom", 0.42);
});
// Sample a single continuous skin. Reuse it to place seams and highlights
// directly on the surface, even around the sloping heel.
const mousePath = (u) => new THREE.CatmullRomCurve3(
  profiles.map((p) => p.getPoint(u / 13)), false, "catmullrom", 0.43,
);
const mousePoint = (u, v) => mousePath(u).getPoint(v);
const skin = new THREE.PlaneGeometry(1, 1, 26, 24);
const skinPosition = skin.attributes.position;
for (let i = 0; i < skinPosition.count; i++) {
  const point = mousePoint((skinPosition.getX(i) + 0.5) * 13, 0.5 - skinPosition.getY(i));
  skinPosition.setXYZ(i, ...point.toArray());
}
skin.computeVertexNormals();
// Retain shared normals at the boundary of the two moulded materials.
const indices = [[], []];
for (let i = 0; i < skin.index.count; i += 6) {
  const u = (i / 6) % 26;
  const v = Math.floor(i / (26 * 6));
  const isButton = v < 11 && u >= 10 && u < 21;
  indices[Number(isButton)].push(...skin.index.array.slice(i, i + 6));
}
for (const [index, mat] of [grip, pearl].entries()) {
  const surface = skin.clone();
  surface.setIndex(indices[index]);
  mesh("Moulded shell", surface, mat, [0, 0, 0], mouse);
}
// Close both ends and taper the foot to follow the outline of the shell.
for (const end of [0, 1]) {
  const points = Array.from({ length: 27 }, (_, i) => mousePoint(i / 2, end));
  const face = new THREE.Shape(points.map(({ x, y }) => new THREE.Vector2(x, y)));
  const geometry = new THREE.ShapeGeometry(face);
  if (!end) {
    geometry.index.array.reverse();
    geometry.computeVertexNormals();
  }
  mesh("Mouse end cap", geometry, end ? grip : pearl, [0, 0, points[0].z], mouse);
}
const edge = Array.from({ length: 25 }, (_, i) => i / 24);
const outline = new THREE.Shape([...edge.map((t) => mousePoint(0, t)), ...edge.reverse().map((t) => mousePoint(13, t))]
  .map(({ x, z }) => new THREE.Vector2(x, -z)));
mesh("Glide plate", new THREE.ExtrudeGeometry(outline, {
  depth: 0.016, bevelSize: 0.002, bevelThickness: 0.002, bevelSegments: 1,
}), trim, [0, -0.073, 0], mouse, horizontal);
function mouldLine(name, path, radius, mat) {
  const points = Array.from({ length: 17 }, (_, i) => path(i / 16));
  mesh(name, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 16, radius, 4),
    mat, [0, 0, 0], mouse);
}
mouldLine("Button split", t => mousePoint(8, t * 0.458), 0.0025, mats.graphite);
mouldLine("Heel parting", t => mousePoint(5 + 5.5 * t, 11 / 24), 0.002, trim);
for (const u of [5, 10.5]) mouldLine("Button edge", t => mousePoint(u, t * 0.46), 0.002, trim);
// Scalloped lines wrap around the palm and flare out over the thumb shelf.
for (let i = 0; i < 6; i++) {
  mouldLine("Palm fluting", t => mousePoint(1.1 + t * 4, 0.31 + i * 0.071 + t * 0.23), 0.0024, grip);
}
const scroll = group("Magnetic wheel", [-0.022, 0.151, -0.14], [-0.36, 0, -0.09], mouse);
panel("Recess", 0.067, 0.144, 0.012, 0.032, [0, 0, 0], mats.graphite, scroll, horizontal, 0.003);
cylinder("Wheel core", 0.053, 0.039, [0, -0.015, 0], mats.silver, scroll, [0, 0, half]);
for (let i = -7; i <= 7; i++) {
  const a = i * 0.16;
  box("Milled wheel", [0.038, 0.0032, 0.0035],
    [0, -0.015 + 0.053 * Math.cos(a), 0.053 * Math.sin(a)], mats.graphite, scroll, 0, [a, 0, 0]);
}
panel("Wheel mode selector", 0.038, 0.053, 0.009, 0.017, [-0.022, 0.184, -0.033], trim, mouse, [-1.36, 0, 0], 0.002);
const thumb = group("Thumb controls", [-0.154, 0.09, -0.101], [-0.29, 0, -0.12], mouse);
panel("Side channel", 0.196, 0.068, 0.029, 0.031, [0, 0.018, 0], trim, thumb, [0, -half, 0], 0.003);
cylinder("Side roller", 0.029, 0.076, [-0.009, 0.019, -0.007], mats.silver, thumb, [half, 0, 0]);
for (let i = -3; i <= 3; i++) ring("Thumb wheel groove", 0.029, 0.0016, [-0.009, 0.019, i * 0.01 - 0.007], mats.graphite, thumb);
for (const z of [-0.046, 0.034])
  panel("Thumb switch", 0.072, 0.021, 0.02, 0.01, [0.019, -0.037, z], trim, thumb, [0, -half, 0], 0.002);

// Cream mug, modeled hollow rim and handle.
const mug = group("Coffee mug", [2.12, 0.035, 0.72]);
const profile = [
  [0, 0],
  [0.148, 0], [0.155, 0.012], [0.181, 0.022], [0.194, 0.046],
  [0.21, 0.442], [0.207, 0.451], [0.2, 0.455], [0.192, 0.451],
  [0.19, 0.442], [0.186, 0.37], [0, 0.37],
].map(([x, y]) => new THREE.Vector2(x, y));
mesh(
  "Ceramic cup",
  new THREE.LatheGeometry(profile, 32),
  mats.cream,
  [0, 0, 0],
  mug,
);
mesh(
  "Coffee surface",
  new THREE.LatheGeometry([new THREE.Vector2(0.193, 0.008),
    new THREE.Vector2(0.183, 0), new THREE.Vector2(0, 0)], 32),
  mats.coffee,
  [0, 0.402, 0],
  mug,
);
mesh(
  "Ceramic handle",
  new THREE.TubeGeometry(new THREE.CubicBezierCurve3(
    new THREE.Vector3(0.199, 0.362, 0), new THREE.Vector3(0.393, 0.425, 0),
    new THREE.Vector3(0.402, 0.151, 0), new THREE.Vector3(0.19, 0.103, 0),
  ), 20, 0.032, 10),
  mats.cream,
  [0, 0, 0],
  mug,
);

// Scarlett Solo 4th generation above the compact black desktop interface.
// The red folded shell, asymmetric controls, and halo gain meters follow the
// official front/top references: https://us.focusrite.com/products/scarlett-solo.
// Keep the left edge clear of the laptop (x <= 0.83).
const audio = group("Audio interfaces", [1.32, 0.09, -0.34]);
panel("Black desktop interface chassis", 0.81, 0.14, 0.45, 0.018,
  [0, -0.005, 0], mats.graphite, audio, [0, 0, 0], 0.003);
panel("Black desktop interface fascia", 0.786, 0.116, 0.004, 0.012,
  [0, -0.005, 0.228], mats.black, audio, [0, 0, 0], 0);
for (const x of [-0.3, 0.3]) {
  for (const z of [-0.16, 0.16]) {
    cylinder("Interface isolation foot", 0.035, 0.019, [x, -0.078, z], mats.rubber, audio);
    cylinder("Scarlett rubber foot", 0.03, 0.02, [x, 0.078, z], mats.rubber, audio);
  }
}
function audioSocket(name, x, y, z, radius, direction = 1) {
  const parent = audio;
  cylinder(`${name} socket rim`, radius, 0.009, [x, y, z], mats.audioKnob, parent, [Math.PI / 2, 0, 0]);
  cylinder(`${name} recessed opening`, radius * 0.71, 0.01, [x, y, z + direction * 0.002], mats.rubber, parent, [Math.PI / 2, 0, 0]);
  ring(`${name} machined lip`, radius * 0.92, 0.0022, [x, y, z + direction * 0.006], mats.silver, parent);
}
function audioDial(name, x, y, z, radius, depth, parent = audio) {
  cylinder(`${name} shadow collar`, radius * 1.03, 0.007, [x, y, z], mats.rubber, parent, [Math.PI / 2, 0, 0]);
  cylinder(`${name} barrel`, radius, depth, [x, y, z + depth / 2], mats.black, parent, [Math.PI / 2, 0, 0]);
  cylinder(`${name} satin cap`, radius * 0.96, 0.003, [x, y, z + depth + 0.002], mats.audioKnob, parent, [Math.PI / 2, 0, 0]);
  box(`${name} indicator`, [0.0026, radius * 0.5, 0.002],
    [x, y + radius * 0.58, z + depth + 0.004], mats.audioInk, parent, 0.001);
  const teeth = radius > 0.06 ? 40 : 24;
  for (let i = 0; i < teeth; i++) {
    const angle = i * Math.PI * 2 / teeth;
    box(`${name} knurled grip`, [0.002, 0.002, depth * 0.75],
      [x + Math.cos(angle) * radius, y + Math.sin(angle) * radius, z + depth * 0.5], mats.audioKnob, parent, 0.001, [0, 0, angle]);
  }
}
// The lower unit has real jack openings and a restrained output control.
for (const x of [-0.29, -0.16]) audioSocket("Lower interface input", x, -0.005, 0.234, 0.032);
audioDial("Lower interface output", 0.275, -0.005, 0.235, 0.044, 0.023);
for (let i = 0; i < 4; i++) box("Lower interface meter", [0.008, 0.006, 0.002],
  [-0.012 + i * 0.017, -0.005, 0.232], i < 2 ? mats.green : mats.audioKnob, audio, 0.001);
// Solo: width / height / depth closely follow its 143 x 46.5 x 96 mm case.
panel("Scarlett red aluminum shell", 0.78, 0.25, 0.522, 0.035,
  [0, 0.215, -0.012], mats.red, audio, [0, 0, 0], 0.003);
panel("Scarlett inset front panel", 0.753, 0.226, 0.005, 0.025,
  [0, 0.215, 0.252], mats.audioFace, audio, [0, 0, 0], 0);
panel("Scarlett rear panel", 0.75, 0.221, 0.005, 0.025,
  [0, 0.215, -0.276], mats.audioFace, audio, [0, 0, 0], 0);
for (const x of [-0.265, -0.109]) {
  ring("Gain halo dark track", 0.043, 0.0035, [x, 0.263, 0.259], mats.black, audio);
  ring("Scarlett gain light", 0.043, 0.0032, [x, 0.263, 0.261], mats.signal, audio, Math.PI * 1.36, -Math.PI * 0.18);
  ring("Scarlett gain peak", 0.043, 0.0032, [x, 0.263, 0.261], mats.signalPeak, audio, Math.PI * 0.19, -Math.PI * 0.37);
  audioDial("Scarlett input gain", x, 0.263, 0.263, 0.034, 0.033);
}
audioSocket("Scarlett instrument input", -0.302, 0.144, 0.261, 0.026);
for (const [x, label] of [[-0.216, "Inst"], [-0.138, "48V"], [-0.06, "Air"]]) {
  cylinder(`Scarlett ${label} switch rim`, 0.019, 0.008, [x, 0.143, 0.262], mats.black, audio, [Math.PI / 2, 0, 0]);
  cylinder(`Scarlett ${label} button`, 0.015, 0.008, [x, 0.143, 0.268], mats.audioKnob, audio, [Math.PI / 2, 0, 0]);
  printing(`Scarlett ${label} print`, label, 0.0105, [x, 0.171, 0.257], mats.audioInk, audio);
}
box("Scarlett channel divider", [0.0008, 0.171, 0.001], [-0.015, 0.219, 0.257], mats.audioKnob, audio, 0.0002);
audioDial("Scarlett output dial", 0.112, 0.216, 0.263, 0.077, 0.042);
audioDial("Scarlett headphone dial", 0.307, 0.274, 0.263, 0.033, 0.027);
audioSocket("Scarlett headphone output", 0.307, 0.148, 0.261, 0.026);
cylinder("Scarlett direct monitoring switch", 0.014, 0.008, [0.219, 0.276, 0.264], mats.audioKnob, audio, [Math.PI / 2, 0, 0]);
printing("Scarlett channel one", "1", 0.011, [-0.309, 0.306, 0.257], mats.audioInk, audio);
printing("Scarlett channel two", "2", 0.011, [-0.153, 0.306, 0.257], mats.audioInk, audio);
printing("Scarlett output label", "Output", 0.0105, [0.108, 0.307, 0.257], mats.audioInk, audio);
printing("Scarlett direct label", "Direct", 0.0105, [0.219, 0.307, 0.257], mats.audioInk, audio);
printing("Scarlett Solo product mark", "Scarlett Solo", 0.017, [0.218, 0.113, 0.257], mats.audioInk, audio);
printing("Focusrite top wordmark", "Focusrite", 0.063, [0, 0.344, -0.035], mats.audioFace, audio, [-Math.PI / 2, 0, 0]);
// Rear XLR microphone input and balanced line outputs are visible on rotation.
audioSocket("Scarlett rear microphone XLR", -0.255, 0.215, -0.286, 0.047, -1);
for (const x of [-0.085, 0.025]) audioSocket("Scarlett rear line output", x, 0.215, -0.286, 0.027, -1);
box("Scarlett USB C port", [0.045, 0.016, 0.005], [0.258, 0.215, -0.283], mats.black, audio, 0.004);
// Compact round white speaker to the left of the laptop.
cylinder("Speaker stand", 0.16, 0.025, [-0.99, 0.035, -0.43], mats.silver);
cylinder(
  "Speaker round body",
  0.18,
  0.055,
  [-0.99, 0.236, -0.42],
  mats.silver,
  scene,
  [Math.PI / 2, 0, 0],
);
cylinder(
  "Speaker fabric face",
  0.168,
  0.009,
  [-0.99, 0.236, -0.384],
  mats.white,
  scene,
  [Math.PI / 2, 0, 0],
);

// Right-hand articulated recording arm. Pivot groups let the runtime bend it:
// Base (yaw) > Lower (shoulder pitch) > Upper (elbow pitch) > Head (kept level).
const ELBOW = [0, 1.09, -0.15];
const TIP = [-0.11, 2.05, -0.63];
const from = (origin, point) => point.map((v, i) => v - origin[i]);
// The boom arm pivots in the socket of a C-clamp gripping the desk's right
// edge (worktop ends at x 3.575, underside at y -0.2). The clamp is static;
// only the arm turns.
const MIC_X = 3.47;
const MIC_Z = 0.51;
const micBase = interactive(group("Interactive_Mic_Base", [MIC_X, 0.052, MIC_Z]));
const micLower = interactive(group("Interactive_Mic_Lower", [0, 0, 0], [0, 0, 0], micBase));
const micUpper = interactive(group("Interactive_Mic_Upper", ELBOW, [0, 0, 0], micLower));
const micHead = interactive(
  group("Interactive_Mic_Head", from(ELBOW, TIP), [0, 0, 0], micUpper),
);

box("Mic clamp top plate", [0.27, 0.034, 0.22], [MIC_X + 0.03, 0.017, MIC_Z], mats.black, scene, 0.012);
cylinder("Mic clamp socket", 0.052, 0.07, [MIC_X, 0.068, MIC_Z], mats.graphite);
box("Mic clamp spine", [0.05, 0.37, 0.2], [3.6, -0.15, MIC_Z], mats.black, scene, 0.012);
box("Mic clamp lower jaw", [0.24, 0.04, 0.2], [3.5, -0.315, MIC_Z], mats.black, scene, 0.012);
cylinder("Mic clamp pressure pad", 0.05, 0.016, [MIC_X, -0.21, MIC_Z], mats.rubber);
cylinder("Mic clamp screw", 0.013, 0.13, [MIC_X, -0.27, MIC_Z], mats.silver);
cylinder("Mic clamp knob", 0.048, 0.05, [MIC_X, -0.37, MIC_Z], mats.graphite);
for (let i = 0; i < 10; i++) {
  const a = (i / 10) * Math.PI * 2;
  box(
    "Mic clamp knob grip",
    [0.012, 0.05, 0.012],
    [MIC_X + Math.cos(a) * 0.049, -0.37, MIC_Z + Math.sin(a) * 0.049],
    mats.black,
    scene,
    0.002,
    [0, -a, 0],
  );
}

// The parallel arms share the same joint axes as the runtime IK solver.
const boom = material("Satin boom arm", "#41464c", 0.36, 0.48);
const axle = [0, 0, Math.PI / 2];
function hinge(at, parent) {
  const [x, y, z] = at;
  cylinder("Arm hinge", 0.069, 0.193, [x + 0.052, y, z], boom, parent, axle);
  for (const direction of [-1, 1]) {
    cylinder("Friction washer", 0.049, 0.014, [x + 0.052 + direction * 0.1, y, z], mats.black, parent, axle);
    cylinder("Stainless hinge bolt", 0.025, 0.021, [x + 0.052 + direction * 0.115, y, z], mats.silver, parent, axle);
  }
}
function boomSegment(parent, end) {
  for (const x of [0, 0.105]) {
    rod("Boom rail", [x, 0, 0], [x + end[0], end[1], end[2]], 0.028, boom, parent);
  }
  const pin = (t) => {
    const [x, y, z] = end.map(v => v * t);
    rod("Spring bar", [x, y, z], [x + 0.105, y, z], 0.011, mats.grille, parent);
    return new THREE.Vector3(x + 0.052, y, z);
  };
  const start = pin(0.17);
  const stop = pin(0.78);
  const direction = stop.clone().sub(start).normalize();
  const u = new THREE.Vector3(1, 0, 0).cross(direction).normalize();
  const v = u.clone().cross(direction);
  const helix = Array.from({ length: 145 }, (_, i) => {
    const a = i * Math.PI / 4;
    return start.clone().lerp(stop, i / 144)
      .addScaledVector(u, 0.032 * Math.cos(a)).addScaledVector(v, 0.032 * Math.sin(a));
  });
  mesh("Steel tension spring", new THREE.TubeGeometry(new THREE.CatmullRomCurve3(helix), 144, 0.006, 4),
    mats.grille, [0, 0, 0], parent);
  hinge(end, parent);
}
hinge([0, 0.09, -0.012], micLower);
boomSegment(micLower, ELBOW);
boomSegment(micUpper, from(ELBOW, TIP));
cable("Lower mic lead", [[0, 1.09, -0.15], [-0.072, 0.67, -0.105], [-0.067, 0.3, -0.012], [-0.26, 0.025, -0.04]], 0.013, micLower);
cable("Upper mic lead", [[0, 0, 0], [-0.14, 0.24, -0.13], [-0.18, 0.65, -0.34], from(ELBOW, TIP)], 0.013, micUpper);

// Side-address condenser. A rounded grille, roll-off ring and two levels
// of elastic suspension read from both the front and the desk camera.
const capsule = group("Microphone capsule", [-0.225, 0.003, 0], [-0.21, -0.22, -0.22], micHead);
const crown = [
  [0, 0.125], [0.106, 0.125], [0.11, 0.142], [0.11, 0.296], [0.106, 0.32],
  [0.094, 0.34], [0.074, 0.352], [0.048, 0.358], [0, 0.36],
].map(([x, y]) => new THREE.Vector2(x, y));
const nickel = material("Woven nickel", "#a0a6ae", 0.37, 0.64);
const grille = new THREE.LatheGeometry(crown, 32);
// Space the woven wires by distance along the curved grille, including its cap.
const distances = [0];
for (let i = 1; i < crown.length; i++) distances.push(distances[i - 1] + crown[i].distanceTo(crown[i - 1]));
for (let i = 0; i < grille.attributes.uv.count; i++) {
  grille.attributes.uv.setY(i, distances[i % crown.length] / distances.at(-1));
}
mesh("Microphone grille", grille, nickel, [0, 0, 0], capsule);
cylinder("Microphone barrel", 0.103, 0.328, [0, -0.035, 0], boom, capsule);
cylinder("XLR collar", 0.068, 0.044, [0, -0.214, 0], mats.graphite, capsule);
cylinder("Cable boot", 0.038, 0.085, [0, -0.27, 0], mats.black, capsule);
cable("Cable return", [[0, -0.31, 0], [0.061, -0.401, -0.01], [0.215, -0.29, -0.02], [0.22, 0.034, -0.05]], 0.014, capsule);
for (const [y, h, mat] of [[0.128, 0.025, mats.silver], [0.097, 0.015, mats.black], [-0.19, 0.014, mats.grille]]) {
  cylinder("Barrel band", 0.113, h, [0, y, 0], mat, capsule);
}
for (let i = 0; i < 4; i++) {
  const a = Math.PI * (i / 2 + 0.25);
  const spoke = group("Grille support", [0, 0, 0], [0, a, 0], capsule);
  box("Mesh rib", [0.012, 0.166, 0.006], [0, 0.22, 0.11], mats.silver, spoke, 0.002);
}
cylinder("Gain dial", 0.032, 0.024, [0, 0.027, 0.107], mats.black, capsule, [half, 0, 0]);
box("Dial notch", [0.004, 0.017, 0.003], [0, 0.042, 0.12], mats.led, capsule, 0.001);
for (const y of [-0.15, -0.05]) {
  mesh("Suspension hoop", new THREE.TorusGeometry(0.164, 0.01, 6, 28),
    boom, [0, y, 0], capsule, horizontal);
}
for (let i = 0; i < 8; i++) {
  const a = i * Math.PI / 4;
  const anchor = (r, y, angle) => [r * Math.sin(angle), y, r * Math.cos(angle)];
  rod("Suspension post", anchor(0.164, -0.15, a), anchor(0.164, -0.05, a), 0.007, mats.grille, capsule);
  for (const s of [-1, 1]) {
    rod("Elastic cord", anchor(0.16, -0.1 + s * 0.05, a), anchor(0.1, -0.1 - s * 0.05, a + 0.58), 0.005, mats.black, capsule);
  }
}
rod("Shock mount bracket", [0, 0, 0], [-0.075, -0.058, 0.025], 0.029, boom, micHead);
cable("Filter gooseneck", [[0, 0, 0], [-0.09, -0.14, 0.15], [-0.32, -0.14, 0.22], [-0.44, 0.016, 0.215]], 0.012, micHead);
const filter = group("Pop shield", [-0.44, 0.19, 0.215], [-0.08, -0.4, 0], micHead);
const gauze = material("Pop filter gauze", "#1d2025", 0.87);
gauze.transparent = true;
gauze.opacity = 0.77;
mesh("Acoustic fabric", new THREE.CircleGeometry(0.178, 36), gauze, [0, 0, 0], filter);
ring("Filter rim", 0.178, 0.014, [0, 0, 0], boom, filter);
ring("Inner lip", 0.165, 0.004, [0, 0, 0.004], mats.grille, filter);

// Shiv's diary: page block and back cover stay put; the front cover hinges on
// the spine so the runtime can open it. The phone and desk controller follow.
const diary = interactive(group("Interactive_Diary", [-2.75, 0.05, 0.89], [0, -0.16, 0]));
box("Book paper", [0.6, 0.067, 0.9], [0, 0.033, 0], mats.paper, diary, 0.008);
box("Teal book cover", [0.64, 0.013, 0.93], [0, -0.006, 0], mats.teal, diary, 0.008);
box("Book spine band", [0.023, 0.085, 0.93], [-0.31, 0.035, 0], mats.orange, diary, 0.003);
const diaryCover = interactive(group("Interactive_Diary_Cover", [-0.31, 0.075, 0], [0, 0, 0], diary));
box("Teal book cover", [0.64, 0.013, 0.93], [0.31, 0, 0], mats.teal, diaryCover, 0.008);
printing("Diary monogram", "SV", 0.116, [0.308, 0.009, -0.069], mats.paper, diaryCover, horizontal);
box("Elastic binding", [0.032, 0.004, 0.93], [0.54, 0.009, 0], mats.graphite, diaryCover, 0.001);
box("Ribbon marker", [0.04, 0.006, 0.11], [-0.13, 0.034, 0.475], mats.orange, diary, 0.001);
const phone = group("Phone", [2.72, 0.058, 0.09], [0, -0.25, 0]);
panel("Phone metal frame", 0.31, 0.64, 0.041, 0.05, [0, 0, 0], mats.graphite, phone, horizontal, 0.005);
panel("Phone dark glass", 0.298, 0.629, 0.007, 0.046, [0, 0.028, 0], mats.screen, phone, horizontal, 0);
panel("Front camera", 0.083, 0.023, 0.002, 0.011, [0, 0.032, -0.285], mats.black, phone, horizontal, 0);
// The standing-desk keypad (raise/lower + height display) is built at
// runtime in components/canvas/desk/StandingDesk.jsx so its keys can work.

// An orange back-edge strip catches the scene lighting without RGB clutter.
box(
  "Warm rear light strip",
  [6.4, 0.008, 0.02],
  [0, -0.05, -1.518],
  mats.led,
  scene,
  0.003,
);

// Shiv's Sony a6400 with the Tamron 70-300 telephoto, resting on the
// back-left of the desk, modelled from a photo of the real body at the desk's
// ~6x scale (body 120 x 67 x 50 mm, lens 148 mm x 77 mm + hood). Local +Z is
// the lens axis, the LCD faces -Z and the grip is on -X (right-hand side seen
// from behind), so the runtime can pick it up and turn the screen to the viewer.
// Back-panel lettering (MENU, Fn, DISP, ISO...) and the LCD are runtime
// canvases in components/canvas/desk/interactions/cameraScreen.js; the
// coordinates below are shared with it through lib/cameraContent.mjs.
const cameraRig = interactive(
  group("Interactive_Camera", [-2.86, 0.034, -0.19], [0, 1.085, 0]),
);
// Rest the camera on the back edge of the body and the rim of the hood.
cameraRig.rotation.order = "YXZ";
cameraRig.rotation.x = -0.038;
const BACK = -0.11; // rear face of the body
const BUTTON_Z = BACK - 0.009;
const facing = [Math.PI / 2, 0, 0]; // cylinder axis along Z
// One continuous ridged band per dial, including the spaces between teeth.
function knurl(name, radius, height, center, count, axis, mat) {
  const band = new THREE.CylinderGeometry(radius, radius, height, count * 2, 1, true);
  const p = band.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const scale = i % (2 * count + 1) % 2 ? 1.053 : 0.991;
    p.setXYZ(i, p.getX(i) * scale, p.getY(i), p.getZ(i) * scale);
  }
  const geometry = band.toNonIndexed();
  geometry.computeVertexNormals();
  mesh(name, geometry, mat, center, cameraRig, axis === "z" ? facing : [0, 0, 0]);
}

// Body: a flat-topped rangefinder slab (no EVF hump on the a6400) with a deep
// leather grip on the right.
const leatherette = material("Camera leatherette", "#222227", 0.7);
const satin = material("Camera magnesium", "#24262a", 0.39, 0.54);
const control = material("Camera dial enamel", "#101115", 0.34, 0.26);
panel("Chassis", 0.708, 0.212, 0.342, 0.031, [0, 0.178, 0], mats.black, cameraRig, horizontal, 0.004);
panel("Base plate", 0.71, 0.214, 0.018, 0.033, [0, 0.012, 0], satin, cameraRig, horizontal, 0.003);
panel("Magnesium top plate", 0.712, 0.213, 0.042, 0.032, [0, 0.375, 0], satin, cameraRig, horizontal, 0.004);
panel("Leather handgrip", 0.188, 0.332, 0.362, 0.072, [-0.266, 0.186, 0.091], leatherette, cameraRig, horizontal, 0.007);
panel("Shutter shoulder", 0.181, 0.26, 0.031, 0.066, [-0.266, 0.383, 0.132], satin, cameraRig, horizontal, 0.005);
panel("Thumb pad", 0.107, 0.155, 0.027, 0.027, [-0.301, 0.308, -0.118], leatherette, cameraRig, [0, 0, -0.055], 0.007);
panel("Grip return", 0.026, 0.23, 0.015, 0.011, [-0.339, 0.14, -0.107], leatherette, cameraRig, [0, 0, 0], 0.003);
for (const side of [-1, 1]) {
  cylinder("Strap pin", 0.018, 0.037, [0.366 * side, 0.337, 0.027], mats.silver, cameraRig, [0, 0, half]);
  ring("Strap lug", 0.027, 0.004, [0.38 * side, 0.315, 0.027], mats.silver, cameraRig).rotation.y = half;
  box("Strap protector", [0.017, 0.035, 0.047], [0.382 * side, 0.287, 0.026], mats.rubber, cameraRig, 0.005);
}
panel("Connector door", 0.146, 0.242, 0.007, 0.014, [0.359, 0.157, 0], satin, cameraRig, [0, half, 0], 0.002);
for (const z of [-0.066, -0.042]) box("Port seam", [0.004, 0.211, 0.005], [0.363, 0.157, z], mats.black, cameraRig, 0);

// Top plate: Multi Interface shoe, pop-up flash seam, rear control dial and
// mode dial at the right edge, shutter with power collar and C1 on the grip.
box("Camera flash housing", [0.13, 0.012, 0.162], [-0.035, 0.402, -0.01], control, cameraRig, 0.004);
box("Shoe plinth", [0.138, 0.017, 0.16], [0.111, 0.405, -0.014], satin, cameraRig, 0.003);
box("Camera multi interface shoe", [0.13, 0.008, 0.1], [0.105, 0.411, -0.01], mats.black, cameraRig, 0.003);
for (const side of [-1, 1])
  box("Camera shoe rail", [0.008, 0.014, 0.1], [0.105 + side * 0.062, 0.414, -0.01], mats.silver, cameraRig, 0.002);
cylinder("Rear control dial", 0.047, 0.041, [-0.304, 0.418, -0.059], control, cameraRig);
knurl("Dial knurl", 0.047, 0.034, [-0.304, 0.418, -0.059], 28, "y", satin);
cylinder("Mode dial", 0.056, 0.04, [-0.188, 0.418, -0.06], satin, cameraRig);
knurl("Mode dial knurl", 0.056, 0.035, [-0.188, 0.418, -0.06], 32, "y", control);
const modeFace = material("Mode dial markings", "#151516", 0.58);
mesh("Marked dial", new THREE.CircleGeometry(0.054, 32), modeFace, [-0.188, 0.439, -0.06], cameraRig, horizontal);
box("Dial index", [0.006, 0.002, 0.016], [-0.188, 0.401, 0.008], mats.legend, cameraRig, 0);
printing("Model number", "6400", 0.018, [0.274, 0.401, -0.04], mats.legend, cameraRig, [-half, 0, Math.PI]);
cylinder("Camera power collar", 0.05, 0.014, [-0.27, 0.404, 0.2], mats.graphite, cameraRig);
cylinder("Camera shutter button", 0.034, 0.024, [-0.27, 0.418, 0.2], satin, cameraRig);
ring("Shutter trim", 0.034, 0.002, [-0.27, 0.425, 0.2], mats.silver, cameraRig).rotation.x = half;
cylinder("Camera C1 button", 0.02, 0.012, [-0.2, 0.406, 0.16], mats.graphite, cameraRig);

// Rear: EVF in the top-left corner with its eye sensor and diopter wheel,
// flash and MENU buttons, AF/MF-AEL lever, Fn, the control wheel, playback
// and trash/C2, and the tilting LCD on its own slab.
panel("Viewfinder housing", 0.159, 0.101, 0.048, 0.019, [0.272, 0.357, BACK - 0.017], satin, cameraRig, [0, 0, 0], 0.005);
panel("Rubber eyecup", 0.15, 0.092, 0.019, 0.018, [0.272, 0.357, BACK - 0.045], mats.rubber, cameraRig, [0, 0, 0], 0.007);
panel("Finder trim", 0.095, 0.062, 0.004, 0.01, [0.284, 0.357, -0.172], satin, cameraRig, [0, 0, 0], 0.002);
panel("EVF window", 0.087, 0.054, 0.003, 0.009, [0.284, 0.357, -0.176], mats.screen, cameraRig, [0, 0, 0], 0.001);
mesh("Ocular lens", new THREE.SphereGeometry(1, 16, 8), mats.glass, [0.284, 0.357, -0.177], cameraRig).scale.set(0.038, 0.025, 0.005);
box("Eye sensor", [0.014, 0.041, 0.004], [0.22, 0.354, -0.171], mats.screen, cameraRig, 0.004);
cylinder("Camera diopter dial", 0.024, 0.014, [0.162, 0.33, BACK - 0.007], mats.graphite, cameraRig, facing);
knurl("Camera diopter knurl", 0.024, 0.012, [0.162, 0.33, BACK - 0.007], 16, "z", mats.black);
for (const x of [-0.018, -0.096]) {
  panel("Control bezel", 0.068, 0.035, 0.008, 0.016, [x, 0.322, BACK - 0.004], satin, cameraRig, [0, 0, 0], 0.002);
  panel("Rear control", 0.059, 0.027, 0.013, 0.012, [x, 0.322, BUTTON_Z], control, cameraRig, [0, 0, 0], 0.002);
}
cylinder("Camera AEL button", 0.03, 0.018, [-0.205, 0.328, BUTTON_Z], mats.graphite, cameraRig, facing);
box("Camera AF/MF lever", [0.05, 0.016, 0.012], [-0.172, 0.312, BUTTON_Z - 0.002], mats.graphite, cameraRig, 0.005, [0, 0, 0.45]);
cylinder("Camera Fn button", 0.027, 0.018, [-0.218, 0.24, BUTTON_Z], mats.graphite, cameraRig, facing);
ring("Control surround", 0.052, 0.003, [-0.262, 0.15, -0.115], satin, cameraRig);
cylinder("Camera control wheel", 0.049, 0.016, [-0.262, 0.15, BUTTON_Z + 0.001], control, cameraRig, facing);
knurl("Camera wheel knurl", 0.046, 0.005, [-0.262, 0.15, -0.127], 32, "z", satin);
ring("Center button surround", 0.027, 0.002, [-0.262, 0.15, -0.128], satin, cameraRig);
cylinder("Camera wheel center button", 0.026, 0.02, [-0.262, 0.15, BUTTON_Z - 0.002], mats.black, cameraRig, facing);
cylinder("Camera playback button", 0.027, 0.018, [-0.218, 0.055, BUTTON_Z], mats.graphite, cameraRig, facing);
cylinder("Camera trash button", 0.027, 0.018, [-0.295, 0.055, BUTTON_Z], mats.graphite, cameraRig, facing);
panel("LCD frame", 0.502, 0.277, 0.014, 0.015, [0.092, 0.147, -0.118], satin, cameraRig, [0, 0, 0], 0.003);
panel("Display glass", 0.482, 0.266, 0.003, 0.011, [0.092, 0.147, -0.129], control, cameraRig, [0, 0, 0], 0.001);
cylinder("LCD hinge", 0.007, 0.47, [0.092, 0.292, -0.118], control, cameraRig, [0, 0, half]);

// Front: mount plate, lens release and the AF illuminator.
box("Camera mount plate", [0.34, 0.34, 0.01], [0.06, 0.2, 0.113], mats.graphite, cameraRig, 0.02);
cylinder("Camera lens release", 0.022, 0.012, [-0.135, 0.12, 0.115], mats.silver, cameraRig, facing);
cylinder("Camera AF illuminator", 0.016, 0.006, [-0.12, 0.33, 0.112], mats.led, cameraRig, facing);

// The long hood in the reference is reversed for storage: it covers most
// of the zoom rubber and ends just ahead of the recessed filter thread.
const lensOrigin = [0.06, 0.2, 0];
function barrel(name, profile, mat) {
  return mesh(name, new THREE.LatheGeometry(profile.map(([r, z]) => new THREE.Vector2(r, z)), 36),
    mat, lensOrigin, cameraRig, facing);
}
const lensInk = material("Telephoto markings", "#28282b", 0.47, 0.24);
const ribbed = material("Lens grip lines", "#151418", 0.72);
const optics = material("Multi-coated optic", "#2b2233", 0.075, 0.39);
barrel("Mount and rear shoulder", [
  [0.162, 0.11], [0.17, 0.114], [0.17, 0.19], [0.182, 0.221], [0.19, 0.234], [0.191, 0.286],
], mats.lens);
barrel("Platinum band", [[0.171, 0.137], [0.173, 0.14], [0.173, 0.155], [0.171, 0.158]], mats.silver);
barrel("Focus grip", [[0.191, 0.286], [0.197, 0.29], [0.197, 0.373], [0.191, 0.378]], ribbed);
barrel("Focal length scale", [[0.192, 0.376], [0.197, 0.486]], lensInk);
barrel("Zoom grip", [[0.195, 0.485], [0.202, 0.49], [0.202, 0.572], [0.195, 0.58]], ribbed);
barrel("Reversed hood", [
  [0.207, 0.577], [0.207, 0.554], [0.235, 0.553], [0.24, 0.558], [0.244, 0.905],
  [0.244, 0.952], [0.241, 0.967], [0.227, 0.992], [0.223, 0.996], [0.212, 0.996],
], control);
barrel("Front baffles", [
  [0.212, 0.996], [0.211, 0.968], [0.194, 0.967], [0.187, 0.959], [0.186, 0.947],
  [0.165, 0.944], [0.157, 0.933], [0.131, 0.931], [0.124, 0.921],
], satin);
barrel("Front element", [[0.125, 0.92], [0.106, 0.926], [0.071, 0.934], [0.04, 0.938], [0, 0.94]], optics);
ring("Retainer", 0.131, 0.004, [0.06, 0.2, 0.931], mats.black, cameraRig);
ring("Filter thread", 0.204, 0.004, [0.06, 0.2, 0.974], mats.graphite, cameraRig);
box("Hood index", [0.005, 0.005, 0.024], [-0.181, 0.2, 0.659], mats.legend, cameraRig, 0);
box("Mount index", [0.004, 0.005, 0.02], [-0.109, 0.2, 0.174], mats.legend, cameraRig, 0);

scene.updateMatrixWorld(true);
const ownerOf = (object) => {
  for (let p = object.parent; p; p = p.parent) if (p.userData.interactive) return p;
  return scene;
};
const inverse = new Map();
const batches = new Map(); // owner -> Map(material -> geometries)
scene.traverse((object) => {
  if (!object.isMesh) return;
  const owner = ownerOf(object);
  if (!inverse.has(owner))
    inverse.set(owner, owner === scene ? new THREE.Matrix4() : owner.matrixWorld.clone().invert());
  let geometry = object.geometry
    .clone()
    .applyMatrix4(inverse.get(owner).clone().multiply(object.matrixWorld));
  // Project the pebbled grain in body space, including the vertical rear grip.
  if (object.material === leatherette) {
    const { position: p, normal: n, uv } = geometry.attributes;
    for (let i = 0; i < p.count; i++) {
      const x = Math.abs(n.getX(i)) > 0.65 ? p.getZ(i) : p.getX(i);
      uv.setXY(i, 0.59 + x * 1.55, 0.01 + p.getY(i) * 2.47);
    }
  } else if (![nickel, modeFace, lensInk, ribbed, optics].includes(object.material)) {
    geometry.deleteAttribute("uv");
  }
  // A uniform attribute set lets parts share a draw call.
  if (geometry.index) {
    const expanded = geometry.toNonIndexed();
    geometry.dispose();
    geometry = expanded;
  }
  if (!batches.has(owner)) batches.set(owner, new Map());
  const byMaterial = batches.get(owner);
  if (!byMaterial.has(object.material)) byMaterial.set(object.material, []);
  byMaterial.get(object.material).push(geometry);
});

const optimized = new THREE.Scene();
optimized.name = scene.name;
const exported = new Map([[scene, optimized]]);
const exportNode = (owner) => {
  if (exported.has(owner)) return exported.get(owner);
  const parentOwner = ownerOf(owner);
  const node = new THREE.Group();
  node.name = owner.name;
  const local =
    parentOwner === scene
      ? owner.matrixWorld.clone()
      : parentOwner.matrixWorld.clone().invert().multiply(owner.matrixWorld);
  local.decompose(node.position, node.quaternion, node.scale);
  exportNode(parentOwner).add(node);
  exported.set(owner, node);
  return node;
};
scene.traverse((object) => {
  if (object.userData.interactive) exportNode(object);
});
let triangles = 0;
for (const [owner, byMaterial] of batches) {
  for (const [mat, geometries] of byMaterial) {
    const combined = mergeVertices(mergeGeometries(geometries, false), 1e-5);
    triangles += combined.index.count / 3;
    const part = new THREE.Mesh(combined, mat);
    part.name = owner === scene ? mat.name : `${owner.name} ${mat.name}`;
    exportNode(owner).add(part);
  }
}

// GLTFExporter uses browser FileReader only to serialize its geometry Blob.
// Node's native Blob provides the same bytes without a DOM or extra packages.
globalThis.FileReader = class {
  async readAsDataURL(blob) {
    this.result = `data:${blob.type};base64,${Buffer.from(await blob.arrayBuffer()).toString("base64")}`;
    this.onloadend?.();
  }
};
const gltf = await new GLTFExporter().parseAsync(optimized, { binary: false });
const buffer = Buffer.from(gltf.buffers[0].uri.split(",")[1], "base64");
gltf.buffers[0].uri = "studio.bin";
gltf.asset.extras = {
  title: scene.name,
  author: "Shiv Vyas",
  description:
    "Original geometric reconstruction of Shiv Vyas’s desk reference: dual displays, laptop, mechanical keyboard and music equipment.",
  source: "scripts/model/build-desk.mjs",
};

// Write a plain glTF to a scratch folder, then compress it into one GLB.
const work = await mkdtemp(join(tmpdir(), "shiv-desk-"));
await writeFile(join(work, "scene.gltf"), JSON.stringify(gltf));
await writeFile(join(work, "studio.bin"), buffer);

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });
const doc = await io.read(join(work, "scene.gltf"));

// Shiv's mint cat bottle, sculpted for the archived alternative desk
// (ideas/shiv-desk-hero). Keep only its meshes and stand it by the right monitor.
// Turned to face the viewer (its sculpt faces -Z) and sized to a real ~25 cm bottle.
const BOTTLE = { position: [2.08, 0.035, -0.32], height: 1.0, yaw: Math.PI };
const alternative = await io.read(
  fileURLToPath(new URL("../../ideas/shiv-desk-hero/models/shiv-desk.glb", import.meta.url)),
);
for (const animation of alternative.getRoot().listAnimations()) animation.dispose();
for (const node of alternative.getRoot().listNodes())
  if (!/Bottle •/.test(node.getName())) node.dispose();
await alternative.transform(prune());
const bottleScene = alternative.getRoot().listScenes()[0];
const bottleBounds = getBounds(bottleScene);
const bottleScale = BOTTLE.height / (bottleBounds.max[1] - bottleBounds.min[1]);
const merged = mergeDocuments(doc, alternative);
const bottleRoot = doc
  .createNode("Cat bottle")
  .setTranslation(BOTTLE.position)
  .setRotation([0, Math.sin(BOTTLE.yaw / 2), 0, Math.cos(BOTTLE.yaw / 2)])
  .setScale([bottleScale, bottleScale, bottleScale]);
const bottleOffset = doc.createNode("Cat bottle origin").setTranslation([
  -(bottleBounds.min[0] + bottleBounds.max[0]) / 2,
  -bottleBounds.min[1],
  -(bottleBounds.min[2] + bottleBounds.max[2]) / 2,
]);
bottleRoot.addChild(bottleOffset);
for (const node of merged.get(bottleScene).listChildren()) bottleOffset.addChild(node);
merged.get(bottleScene).dispose();
doc.getRoot().listScenes()[0].addChild(bottleRoot);
await doc.transform(unpartition());
await doc.transform(
  dedup(),
  prune({ keepLeaves: true, keepAttributes: true }),
  meshopt({ encoder: MeshoptEncoder, level: "high" }),
);
await mkdir(destination, { recursive: true });
await io.write(`${destination}scene.glb`, doc);
await rm(work, { recursive: true, force: true });

console.log(
  JSON.stringify(
    {
      nodes: [...exported.values()].length - 1,
      materials: gltf.materials.length,
      triangles,
      rawGeometryBytes: buffer.length,
      glbBytes: (await stat(`${destination}scene.glb`)).size,
    },
    null,
    2,
  ),
);
