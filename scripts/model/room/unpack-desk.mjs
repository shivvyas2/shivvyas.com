import { NodeIO } from "@gltf-transform/core"; import { ALL_EXTENSIONS } from "@gltf-transform/extensions"; import { MeshoptDecoder } from "meshoptimizer"; import { dequantize } from "@gltf-transform/functions";
await MeshoptDecoder.ready; const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });
const doc = await io.read("public/desktop_pc/scene.glb"); await doc.transform(dequantize()); for (const e of doc.getRoot().listExtensionsUsed()) if (/meshopt|quantiz/i.test(e.extensionName)) e.dispose();
await io.write(process.argv[2], doc); for (const m of doc.getRoot().listMaterials()) console.log(m.getName(), m.getBaseColorFactor().map(v=>+v.toFixed(2)).join(","), "r", m.getRoughnessFactor().toFixed(2));
for (const n of doc.getRoot().listNodes()) console.log("NODE", n.getName(), n.getTranslation().map(v=>+v.toFixed(2)).join(","));
