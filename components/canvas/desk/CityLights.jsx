import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useTexture } from "@react-three/drei";
import { AdditiveBlending, BufferAttribute, BufferGeometry, SRGBColorSpace, ShaderMaterial, Vector3 } from "three";
import { SKYLINE, placeLights } from "./lib/cityLights.mjs";
import { FOCUS } from "./lib/headOrbit.mjs";

const focus = new Vector3(...FOCUS);
const eye = new Vector3();

// The size of an out-of-focus light on film is aperture * |d - f| / d, where d
// is its distance and f the focus distance. The same light spread over a bigger
// disc is dimmer, so brightness falls as size grows.
const vertexShader = /* glsl */ `
  attribute float seed;
  attribute vec3 tint;
  uniform float uFocus, uHeight, uTime, uAmount;
  varying float vLight;
  varying vec3 vColor;
  void main() {
    vec3 p = position;
    vec4 view = modelViewMatrix * vec4(p, 1.0);
    float d = max(-view.z, 0.3);
    float size = clamp(0.0068 * abs(d - uFocus) / d * mix(0.4, 1.7, seed * seed), 0.002, 0.02);
    gl_Position = projectionMatrix * view;
    gl_PointSize = size * uHeight;
    float twinkle = 0.8 + 0.2 * sin(uTime * (0.4 + seed) + seed * 90.0);
    vLight = uAmount * twinkle * clamp(0.0045 / size, 0.2, 0.9) * mix(0.55, 1.2, fract(seed * 7.3));
    vColor = tint;
  }
`;

// A real lens draws an even disc with a slightly brighter rim, not a soft blob.
const fragmentShader = /* glsl */ `
  varying float vLight;
  varying vec3 vColor;
  void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    float edge = fwidth(r) * 1.5;
    float disc = 1.0 - smoothstep(1.0 - edge, 1.0, r);
    float rim = smoothstep(0.72, 0.97, r) * 0.55;
    gl_FragColor = vec4(vColor * (0.62 + rim) * disc * vLight, 1.0);
  }
`;

/** The night skyline outside the glass wall, its brightest windows thrown out of focus. */
export default function CityLights({ strength }) {
  const points = useRef(null);
  const sky = useRef(null);
  const skyline = useTexture("/desktop_pc/room/city.webp", (map) => (map.colorSpace = SRGBColorSpace));
  const geometry = useMemo(() => {
    const { positions, seeds, tints } = placeLights();
    const shape = new BufferGeometry();
    shape.setAttribute("position", new BufferAttribute(positions, 3));
    shape.setAttribute("seed", new BufferAttribute(seeds, 1));
    shape.setAttribute("tint", new BufferAttribute(tints, 3));
    return shape;
  }, []);
  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: { uFocus: { value: 8 }, uHeight: { value: 900 }, uTime: { value: 0 }, uAmount: { value: 0 } },
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    [],
  );
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );

  useFrame(({ camera, clock, gl }) => {
    points.current.visible = sky.current.visible = strength.current > 0;
    sky.current.material.opacity = strength.current;
    if (!points.current.visible) return;
    const { uFocus, uHeight, uTime, uAmount } = material.uniforms;
    uFocus.value = camera.getWorldPosition(eye).distanceTo(focus);
    uHeight.value = gl.domElement.height;
    uTime.value = clock.elapsedTime;
    uAmount.value = strength.current;
  });

  return (
    <>
      <mesh ref={sky} position={SKYLINE.center} rotation-y={Math.PI / 2} renderOrder={-4} visible={false} raycast={() => null}>
        <planeGeometry args={[SKYLINE.width, SKYLINE.height]} />
        <meshBasicMaterial map={skyline} transparent depthWrite={false} />
      </mesh>
      <points
        ref={points}
        geometry={geometry}
        material={material}
        renderOrder={-3}
        visible={false}
        frustumCulled={false}
        raycast={() => null}
      />
    </>
  );
}
