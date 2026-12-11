// Which parts of an assembly are seen from outside: renders each top node of a GLB (an assembly, as step-extract.mjs
// writes them) alone, in ID colours, from 80 directions in headless Chromium, and counts the pixels of each part.
// Parts inside a case (springs, teeth, pawls) get few or none.
//
//   node tools/assets/explore/visible.mjs <in.glb> [--min 0.001 --out <out.glb>]
//
// Prints per top node its parts by pixels seen. With --out, writes a copy without the parts whose share of their top
// node's pixels is below --min (default 0.001, i.e. 0.1 %). The top nodes' parts must be direct mesh children.
// Findings (hardtail shifter): the case, clamp, both levers and the cable adjuster each show 140k to 525k pixels of
// 3.3M; teeth, springs, pawls and bushings 0 to 200; 0.1 % keeps the outside and the screws seen through its holes.
// The brake levers have no hidden parts (their smallest, a washer, has 0.11 %).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf('--' + name); return i < 0 ? fallback : args[i + 1]; };
const file = path.relative(repo, path.resolve(args[0])).split(path.sep).join('/');
const min = +opt('min', '0.001'), out = opt('out');

const types = { '.js': 'text/javascript', '.html': 'text/html', '.glb': 'model/gltf-binary' };
const srv = http.createServer((q, s) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  const f = u.startsWith('/repo/') ? path.join(repo, u.slice(6)) : path.join(here, u === '/' ? 'visible.html' : u);
  fs.readFile(f, (e, b) => { if (e) { s.writeHead(404); s.end(); return; } s.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); s.end(b); });
}).listen(0);
const { chromium } = await import(pathToFileURL(path.join(repo, 'node_modules/playwright/index.mjs')).href);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let result;
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log('page error:', e.message));
  await page.goto(`http://localhost:${srv.address().port}/visible.html?file=${encodeURIComponent(file)}`);
  await page.waitForFunction('window.done', null, { timeout: 600000 });
  result = await page.evaluate(() => window.result);
} finally {
  await browser.close();
  srv.close();
}

for (const { root, parts } of result) {
  const total = parts.reduce((s, p) => s + p.px, 0);
  console.log(`${root}: ${parts.length} parts, ${total} px`);
  for (const p of [...parts].sort((a, b) => b.px - a.px)) console.log(`  ${(p.px / total * 100).toFixed(3).padStart(7)} %  ${String(p.tris).padStart(6)} tris  ${p.name}${p.px / total < min ? '   (hidden)' : ''}`);
}

if (out) {
  const { NodeIO } = await import('@gltf-transform/core');
  const { prune } = await import('@gltf-transform/functions');
  const io = new NodeIO();
  const doc = await io.read(args[0]);
  const tops = doc.getRoot().listScenes()[0].listChildren();
  if (tops.length !== result.length) throw new Error('top nodes differ between the page and the file');
  let dropped = 0;
  for (const [k, top] of tops.entries()) {
    const { parts } = result[k];
    const kids = top.listChildren();
    if (kids.length !== parts.length || kids.some((n, i) => n.getName() !== parts[i].name)) throw new Error(`${top.getName()}: its parts are not direct mesh children`);
    const total = parts.reduce((s, p) => s + p.px, 0);
    kids.forEach((n, i) => { if (parts[i].px / total < min) { n.dispose(); dropped++; } });
  }
  await doc.transform(prune());
  await io.write(out, doc);
  console.log(`${out}: ${dropped} hidden parts left out, ${(fs.statSync(out).size / 1024).toFixed(0)} KB`);
}
