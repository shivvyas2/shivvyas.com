import { BufferAttribute, CanvasTexture, SRGBColorSpace } from "three";

// Long, irregular fibres wrap over the eased front edge. Vary the width of
// neighbouring growth rings together so the grain follows the cut of the wood.
function walnut(g, width, height, random) {
  g.fillStyle = "#87502e";
  g.fillRect(0, 0, width, height);
  for (let y = -25; y < height + 25; y += 0.6) {
    g.beginPath();
    const phase = random() * 6;
    for (let x = 0; x <= width; x += 4) {
      const curve = Math.sin(x * 0.009 + y * 0.028) * 4 + Math.sin(x * 0.021 - y * 0.056);
      const figure = Math.exp(-(((x - 320) / 130) ** 2)) * Math.sin(y * 0.046) * 10;
      g.lineTo(x, y + curve + figure + Math.sin(x * 0.05 + phase) * 0.5 + random() * 0.7);
    }
    g.lineWidth = 0.5 + random() * 1.5;
    g.globalAlpha = 0.06 + random() * 0.14;
    g.strokeStyle = random() + Math.sin(y * 0.4) * 0.22 > 0.5 ? "#dc995d" : "#351809";
    g.stroke();
  }
  g.globalAlpha = 1;
}

function leather(g, width, height, random) {
  const grain = g.createImageData(width, height);
  for (let i = 0; i < grain.data.length; i += 4) {
    const speck = (random() - 0.5) * 24;
    grain.data[i] = 180 + speck;
    grain.data[i + 1] = 121 + speck;
    grain.data[i + 2] = 74 + speck;
    grain.data[i + 3] = 255;
  }
  g.putImageData(grain, 0, 0);
  g.beginPath();
  g.roundRect(8, 8, width - 16, height - 16, 15);
  g.lineWidth = 2;
  g.strokeStyle = "#78412388";
  g.stroke();
  g.setLineDash([5, 3]);
  g.strokeStyle = "#ffd2a5a6";
  g.lineWidth = 1.4;
  g.stroke();
}

function etchedGlass(g, width, height) {
  const light = g.createLinearGradient(0, 0, width, height);
  light.addColorStop(0, "#a5afb9");
  light.addColorStop(0.45, "#e8ecf0");
  light.addColorStop(0.47, "#dfe4e9");
  light.addColorStop(1, "#b5bdc3");
  g.fillStyle = light;
  g.fillRect(0, 0, width, height);
}

function nickelMesh(g, width, height) {
  g.fillStyle = "#31363b";
  g.fillRect(0, 0, width, height);
  // Crossed wire with a narrow polished highlight. The mipmaps average
  // the weave to brushed metal when the mic is small in the hero.
  for (const sign of [-1, 1]) {
    g.beginPath();
    for (let x = -height; x <= width + height; x += 16) {
      g.moveTo(x, 0);
      g.lineTo(x + sign * height, height);
    }
    g.strokeStyle = "#afb6bd";
    g.lineWidth = 5;
    g.stroke();
    g.strokeStyle = "#ffffff";
    g.lineWidth = 2.25;
    g.stroke();
  }
}

function makeTexture(draw, height, width = 1024) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  let seed = 92;
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  draw(canvas.getContext("2d"), canvas.width, height, random);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

// Flat surfaces drop UVs during compression. Project from above using the mesh's
// own quantized coordinates, allowing some extra length to wrap the edges.
function surfaceUvs(geometry, wrap) {
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox;
  const p = geometry.attributes.position;
  const uv = new BufferAttribute(new Float32Array(p.count * 2), 2);
  for (let i = 0; i < p.count; i++) {
    const x = (p.getX(i) - min.x) / (max.x - min.x);
    const z = (p.getZ(i) - min.z) / (max.z - min.z);
    const edge = wrap ? (0.06 * (p.getY(i) - min.y)) / (max.y - min.y) : 0;
    uv.setXY(i, x, edge + z * (1 - 2 * edge));
  }
  geometry.setAttribute("uv", uv);
}

export function finishSurfaces(scene) {
  const wood = makeTexture(walnut, 512);
  const textures = new Map([
    ["Warm walnut desktop", wood],
    ["Walnut end grain", wood],
    ["Cognac desk mat", makeTexture(leather, 392)],
    ["Etched trackpad glass", makeTexture(etchedGlass, 96, 128)],
    ["Woven nickel", makeTexture(nickelMesh, 320, 512)],
  ]);
  const restore = [];
  scene.traverse((part) => {
    if (!part.isMesh) return;
    const original = part.material;
    const texture = textures.get(original.name);
    if (!texture) return;
    if (!part.geometry.attributes.uv) surfaceUvs(part.geometry, texture === wood);
    const material = original.clone();
    material.map = texture;
    material.color.setScalar(original.name === "Walnut end grain" ? 0.48 : 1);
    if (original.name === "Woven nickel") {
      material.bumpMap = texture;
      material.bumpScale = 0.002;
    }
    part.material = material;
    restore.push(() => {
      part.material = original;
      material.dispose();
    });
  });
  return () => {
    restore.forEach((undo) => undo());
    new Set(textures.values()).forEach((texture) => texture.dispose());
  };
}
