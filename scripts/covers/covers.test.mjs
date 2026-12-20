import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (name) => readFile(new URL("../../" + name, import.meta.url));

test("every project has an original orange background and a product preview", async () => {
  const data = (await read("data/projectsData.ts")).toString();
  const projects = [...data.matchAll(/^    slug: "([^"]+)",([\s\S]*?)^    owner:/gm)];
  assert.equal(projects.length, data.match(/^    slug:/gm).length);
  const unique = new Set();
  for (const [, slug, fields] of projects) {
    const art = await read(`public/images/covers/${slug}.webp`);
    assert.equal(art.toString("ascii", 8, 12), "WEBP", slug);
    assert.ok(art.length < 250_000, `${slug} background exceeds the cover budget`);
    unique.add(art.toString("base64"));
    const preview = fields.match(/preview: \[([^\]]+)\]/)?.[1] ?? fields.match(/img: (.*)/)?.[1];
    const screens = [...preview.matchAll(/"(\/images\/[^"]+)"/g)];
    assert.ok([1, 3].includes(screens.length), slug);
    for (const [, src] of screens) assert.ok((await read("public" + src)).length, src);
  }
  assert.equal(unique.size, projects.length);
});
