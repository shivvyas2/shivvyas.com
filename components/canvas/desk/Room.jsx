import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useGLTF, useTexture } from "@react-three/drei";
import { DoubleSide, MeshBasicMaterial, SRGBColorSpace, Vector3 } from "three";
import CityLights from "./CityLights";

const FOLDER = "/desktop_pc/room";
const PARTS = ["wall", "shell", "props", "spines", "top", "glass"];
// The desk surfaces that swap for the baked ones, which carry their shadows.
const REPLACED = ["Warm walnut desktop", "Walnut end grain", "Cognac desk mat"];
// How much of the studio lighting is left on the objects in the dark room.
const STUDIO = { HemisphereLight: 0.1, DirectionalLight: 0.05, PointLight: 0.12 };
const ENVIRONMENT = 0.2;
const EXPOSURE = 1.5 * 0.42; // 1.5 undoes the scaling in scripts/model/room/convert.py
// Warmer and more orange than the real room, on purpose. Less green keeps it from going yellow.
const WALLS = [1.35, 0.9, 0.56];
const WOOD = [1.05, 0.68, 0.42];
const BOOKS = [0.95, 0.76, 0.58]; // less orange, so each cover keeps its own colour
const TINT = { top: WOOD, spines: BOOKS };
const FROSTED = 0.3; // how solid the clear shelf panels look
const at = new Vector3();

/**
 * Shiv's room at night. Its light was calculated in Blender and saved into the
 * textures (scripts/model/room), so the soft bounced light costs nothing here.
 * Only the objects on the desk are lit live, by lights matching the baked ones.
 */
export default function Room({ strength }) {
  const scene = useThree((s) => s.scene);
  const { nodes } = useGLTF(`${FOLDER}/room.glb`);
  const maps = useTexture(PARTS.map((part) => `${FOLDER}/${part}.webp`));
  const top = useRef(null);
  const lights = useRef(null);
  // The room can finish loading after 3D is already on, so it fades in by itself.
  const shown = useRef(0);
  const loaded = useRef(0);

  const materials = useMemo(
    () =>
      maps.map((map, index) => {
        map.flipY = false; // glTF texture coordinates
        map.colorSpace = SRGBColorSpace;
        map.anisotropy = 8;
        map.needsUpdate = true;
        const material = new MeshBasicMaterial({ map, transparent: true });
        if (PARTS[index] === "glass") Object.assign(material, { side: DoubleSide, depthWrite: false });
        material.color.setRGB(...(TINT[PARTS[index]] ?? WALLS)).multiplyScalar(EXPOSURE);
        return material;
      }),
    [maps],
  );
  useEffect(() => () => materials.forEach((material) => material.dispose()), [materials]);

  // Dim the studio lights while the room is showing, and put everything back after.
  const studio = useRef([]);
  const surfaces = useRef([]);
  useEffect(() => {
    const own = new Set(lights.current.children);
    const environment = scene.environmentIntensity;
    scene.traverse((part) => {
      if (part.isLight && !own.has(part) && STUDIO[part.type]) studio.current.push({ part, full: part.intensity });
      if (part.isMesh && REPLACED.includes(part.material?.name)) surfaces.current.push(part);
    });
    return () => {
      studio.current.forEach(({ part, full }) => (part.intensity = full));
      surfaces.current.forEach((part) => (part.visible = true));
      studio.current = [];
      surfaces.current = [];
      scene.environmentIntensity = environment;
    };
  }, [scene]);

  useFrame((_, delta) => {
    loaded.current = Math.min(1, loaded.current + Math.min(delta, 0.05) * 1.2);
    const amount = (shown.current = Math.min(strength.current, loaded.current));
    materials.forEach((material, index) => (material.opacity = amount * (PARTS[index] === "glass" ? FROSTED : 1)));
    studio.current.forEach(({ part, full }) => (part.intensity = full * (1 + (STUDIO[part.type] - 1) * amount)));
    scene.environmentIntensity = 1 + (ENVIRONMENT - 1) * amount;
    lights.current.children.forEach((light) => (light.intensity = light.userData.full * amount));
    const swap = amount > 0.5;
    top.current.visible = swap;
    surfaces.current.forEach((part) => (part.visible = !swap));
    // The worktop rides up and down with the standing desk.
    const desk = surfaces.current[0]?.parent;
    if (desk) top.current.position.y = desk.getWorldPosition(at).y;
  });

  return (
    <>
      {PARTS.map((part, index) => (
        <mesh
          key={part}
          ref={part === "top" ? top : undefined}
          geometry={nodes[`room_${part}`].geometry}
          material={materials[index]}
          // City, then its lights, then the room, then the clear panels over all of it.
          renderOrder={part === "glass" ? -1 : -2}
          raycast={() => null}
        />
      ))}
      <CityLights strength={shown} />
      <group ref={lights}>
        {/* The lamp behind the left monitor, the two screens, and a little fill. */}
        <pointLight position={[-0.72, 3.1, -1.5]} color="#ff9a45" distance={9} intensity={0} userData={{ full: 16 }} />
        <pointLight position={[-1.6, 1.7, -0.45]} color="#d3e4ff" distance={6} intensity={0} userData={{ full: 1.8 }} />
        <pointLight position={[1.37, 1.75, -0.5]} color="#adc6ff" distance={6} intensity={0} userData={{ full: 1.6 }} />
        <pointLight position={[-3, 5, 7]} color="#ffc48c" distance={20} intensity={0} userData={{ full: 20 }} />
      </group>
    </>
  );
}
