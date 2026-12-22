// Splits the PrepBoard cover for 3D mode: the three countdown cards become
// their own see-through images, and the picture is cleaned up behind them.
// Run from the repo root: node scripts/covers/prepboard-layers.mjs
import sharp from "sharp";

const SOURCE = "public/images/prepboard/photos/cover.jpg";
const OUT = "public/images/prepboard/layers";
const { data: src, info } = await sharp(SOURCE).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const W = info.width, H = info.height;
const S = W / 2420; // positions below were read off a 2420 px wide view
const px = (n) => Math.round(n * S);

// --- cards: everything inside the orange outline, trimmed a little so no background shows at the edge
const CARDS = { days: [292, 792, 500, 1002], hours: [550, 748, 776, 975], min: [826, 804, 1032, 1012] };
const TRIM = 5;
const orange = (i) => src[i] > 170 && src[i] - src[i + 2] > 95 && src[i + 1] < 150;
const mask = new Uint8Array(W * H);
for (const [name, box] of Object.entries(CARDS)) {
  const [x0, y0, x1, y1] = box.map(px);
  const w = x1 - x0, h = y1 - y0;
  const rows = Array.from({ length: h }, () => [w, -1]), cols = Array.from({ length: w }, () => [h, -1]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (orange(((y + y0) * W + x + x0) * 3)) {
    rows[y] = [Math.min(rows[y][0], x), Math.max(rows[y][1], x)];
    cols[x] = [Math.min(cols[x][0], y), Math.max(cols[x][1], y)];
  }
  const out = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const inside = Math.min(x - rows[y][0], rows[y][1] - x, y - cols[x][0], cols[x][1] - y);
    if (inside >= -6) mask[(y + y0) * W + x + x0] = 1;
    const i = ((y + y0) * W + x + x0) * 3, o = (y * w + x) * 4;
    out.set([src[i], src[i + 1], src[i + 2], 255 * Math.min(1, Math.max(0, (inside - TRIM) / 2))], o);
  }
  await sharp(out, { raw: { width: w, height: h, channels: 4 } }).resize(Math.round(w / 1.6)).webp({ quality: 90 }).toFile(`${OUT}/${name}.webp`);
  console.log(name, { x: +(x0 / W * 100).toFixed(2), y: +(y0 / H * 100).toFixed(2), w: +(w / W * 100).toFixed(2), h: +(h / H * 100).toFixed(2) });
}

// --- the picture behind them
const plate = Float32Array.from(src);
const at = (x, y) => (Math.min(H - 1, Math.max(0, Math.round(y))) * W + Math.min(W - 1, Math.max(0, Math.round(x)))) * 3;
const average = (x, y, dx, dy) => {
  const c = [0, 0, 0]; let n = 0;
  for (let j = -dy; j <= dy; j++) for (let i = -dx; i <= dx; i++, n++) { const k = at(x + i, y + j); for (let q = 0; q < 3; q++) c[q] += src[k + q]; }
  return c.map((v) => v / n);
};
const put = (x, y, c, a = 1) => { const k = at(x, y); for (let q = 0; q < 3; q++) plate[k + q] += (c[q] - plate[k + q]) * a; };

const LEAN = -0.0388; // the monitor's edges tilt this much per pixel down
// 1. Wall, left of the monitor: plain enough to blend from clean rows above and below,
//    which also removes the cards' painted shadows (the site draws moving ones).
{
  const [l, t, r, b] = [170, 730, 604, 1165].map(px);
  for (let x = l; x < r; x++) {
    const from = average(x, t, 6, 4), to = average(x, b, 6, 4);
    for (let y = t; y < b; y++) {
      if (x > px(603) + (y - px(730)) * LEAN - 6) continue; // stop at the monitor
      const u = (y - t) / (b - t), side = Math.min(1, (x - l) / px(60));
      put(x, y, from.map((v, q) => v + (to[q] - v) * u), side);
    }
  }
}
// 2. Screen: the panels run level, so repeat one clean strip leftwards.
{
  const [l, t, r, b] = [694, 752, 1064, 1012].map(px);
  for (let y = t; y < b; y++) {
    const words = y > px(836) && y < px(872);
    for (let x = l + Math.round((y - t) * LEAN); x < r; x++) {
      const edge = Math.min(1, (y - t) / 12, (b - y) / 30, (r - x) / 8);
      put(x, y, average(px(1135), (words ? px(832) : y) + (px(1135) - x) * -0.008, 8, 0), Math.max(0, edge));
    }
  }
}
// The orange glow under the cards: back to neutral, close to white.
{
  const [l, t, r, b] = [690, 1000, 1110, 1090].map(px);
  for (let y = t; y < b; y++) for (let x = l; x < r; x++) {
    const k = at(x, y), top = Math.max(plate[k], plate[k + 1], plate[k + 2]);
    if (top < 150) continue;
    const v = 253 - (253 - top) * 0.45;
    put(x, y, [v, v, v], Math.min(1, (y - t) / 10, (b - y) / 60, (r - x) / 60));
  }
}
// 3. Monitor edge and sidebar: carry the clean rows above and below along the lean.
{
  const t = px(755), b = px(973);
  for (let y = t; y <= b; y++) for (let x = px(540); x < px(700) + (y - t) * LEAN; x++) {
    if (!mask[y * W + x] && x < px(585)) continue;
    const u = (y - t) / (b - t), up = average(x - (y - t) * LEAN, t - 2, 0, 1), down = average(x + (b - y) * LEAN, b + 2, 0, 1);
    put(x, y, up.map((v, q) => v + (down[q] - v) * u));
  }
  // The three sidebar buttons that were hidden, borrowed from the ones above.
  const R = px(27);
  [591, 659, 523].forEach((from, n) => {
    const to = 796 + n * 69, dx = Math.round(px(to - from) * LEAN), cx = px(655 + (from - 659) * LEAN);
    for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
      const d = Math.hypot(i, j); if (d > R) continue;
      const k = at(cx + i, px(from) + j); put(cx + i + dx, px(to) + j, [src[k], src[k + 1], src[k + 2]], Math.min(1, (R - d) / 8));
    }
  });
}
await sharp(Buffer.from(Uint8ClampedArray.from(plate)), { raw: { width: W, height: H, channels: 3 } }).resize(2000).webp({ quality: 84 }).toFile(`${OUT}/screen.webp`);
