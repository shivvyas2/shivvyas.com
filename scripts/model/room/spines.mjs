// Prints every book spine in books.json onto one sheet: work/spines.png.
// Rows are ROW units tall in the same order as the list; bake.py reads them back.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
const here = new URL(".", import.meta.url).pathname;
const SCALE = 560, ROW = 0.5, LONG = 1.4;
const books = JSON.parse(readFileSync(`${here}books.json`)).filter((b) => !b.cover);
const spines = books.map((b, i) => `<div class="s" style="left:${(i % 3) * LONG * SCALE}px;top:${Math.floor(i / 3) * ROW * SCALE}px;width:${b.h * SCALE}px;height:${b.w * SCALE}px;background:${b.bg};color:${b.fg};font-family:${b.font}">
<i></i><p class="a">${b.author.toUpperCase()}</p><p class="t">${b.title}</p><i class="r"></i></div>`).join("");
writeFileSync(`${here}work/spines.html`, `<style>*{margin:0;box-sizing:border-box}body{background:#222}.s{position:absolute;overflow:hidden;display:flex;flex-direction:column;justify-content:center;align-items:center;line-height:1;white-space:nowrap}
i{position:absolute;left:3.5%;top:0;bottom:0;border-left:4px solid;opacity:.65}i.r{left:auto;right:3.5%}.a{font-weight:700;letter-spacing:.02em}.t{margin-top:.18em}</style>${spines}
<script>for(const s of document.querySelectorAll('.s'))for(const [q,k] of [['.a',.52],['.t',.27]]){const p=s.querySelector(q);let z=s.clientHeight*k;p.style.fontSize=z+'px';const m=s.clientWidth*.86;if(p.offsetWidth>m)p.style.fontSize=z*m/p.offsetWidth+'px'}</script>`);
execFileSync("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", "--hide-scrollbars", `--user-data-dir=${here}work/chrome`, "--force-device-scale-factor=1", `--window-size=${Math.round(3 * LONG * SCALE)},${Math.round(Math.ceil(books.length / 3) * ROW * SCALE)}`, `--screenshot=${here}work/spines.png`, `file://${here}work/spines.html`], { stdio: "ignore", timeout: 30000 });
