// Records a phone-sized walk through a flow on a demo bike, then cuts a GIF from it with ffmpeg. The README's demo is
// `quick-check` (the three checks of the quick check, two answered "good"); `rear-derailleur` walks steps 1 to 4 of
// the rear-shifting tutorial.
//
//   npm run build && npm run demo:gif                 record the README demo, then cut from its first card to its last (about 10 s)
//   npm run demo:gif -- --from <card> --to <card>     cut between two cards (the timeline is printed after recording)
//   npm run demo:gif -- --reuse --from a --to b       cut again from the last recording, no new recording
//   options: --demo <name>  --out <file> (the demo's own, docs/media/<name>.gif)  --width 320  --fps 12  --colors 64  --pad 0.3 (s before --from)
//   (a GIF has 256 colours at most; these settings are the least that still looks fine. More colours or fps grow it quickly.)
//
// The stills next to the GIF in docs/media/ are 2x screenshots of the rear-shifting tutorial: its intro and two cards:
//   npm run shots -- --only road-stand --card intro,check-high-limit,check-cable-tension
//   then scratch/shots/slow/road-stand-390x844/*.png, scaled to 520 px wide (ffmpeg -vf scale=520:-1:flags=lanczos).
//   A changed picture gets a new file name: under the old one, caches (GitHub's image proxy) keep showing the old picture.
//
// Needs `dist/` (npm run build) and ffmpeg on the PATH. It opens a real (headed) Chrome window: headless WebGL is
// drawn by the CPU and would be choppy on video. The recording and its timeline go to scratch/demo/ (git-ignored).
// Taps are invisible in a video, so a small ripple is drawn at every tap (injected into the recorded page only).
// The walk reuses the ideas of player/e2e/slow.ts (a data-test id per button). Another recording: add an entry to
// DEMOS below and run `npm run demo:gif -- --demo <name>`; with no --demo it records `quick-check`.

import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { extname, join, resolve } from 'node:path';
import { chromium } from 'playwright';

const REPO = resolve(import.meta.dirname, '..');
const WORK = join(REPO, 'scratch/demo');
const RAW = join(WORK, 'raw.webm');
const TIMELINE = join(WORK, 'timeline.json');
const PORT = 4190;
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.txt': 'text/plain', '.glb': 'model/gltf-binary' };

interface Demo {
  /** the data-test ids tapped on Care to start the flow: its door, then its entry (a tutorial's is `tutorial-<id>`) */
  open: string[];
  /** a demo bike of the garage; it keeps its own facts except `facts` */
  garage: string;
  facts: Record<string, unknown>;
  /** the way of holding the bike (choice hold_bike) */
  hold: string;
  /** bike questions: fact key -> answer value (else the first answer) */
  answers: Record<string, string>;
  /** card id -> the answer tapped on it, after the dwell (else the card goes on with the down key) */
  taps?: Record<string, string>;
  /** the first card of the GIF (unless --from says otherwise) */
  from: string;
  /** the card that ends the walk: the GIF stops just before it appears (unless --to says otherwise) */
  to: string;
  /** the GIF shows the `to` card too, for as long as the others, then stops (mark `end`) */
  showTo?: boolean;
  /** where the GIF goes unless --out says otherwise */
  out: string;
}

/** The demos. A new recording: add an entry (card ids and answers: `npm run walk` or player/e2e/slow.ts), run with --demo <name>. */
const DEMOS: Record<string, Demo> = {
  'quick-check': {
    open: ['door-routine', 'routine'],
    garage: 'road-bike-stand',
    facts: { 'bike.category': 'road_gravel', 'bike.ebike': false, 'drive.gear_type': 'derailleur', 'drive.shifting': 'mechanical', 'drive.rear_speeds': 11 },
    hold: 'stand',
    answers: {},
    taps: { 'derailleur-alignment': 'straight', 'chain-condition': 'clean' }, // two good answers: the check flies twice
    from: 'derailleur-alignment', // check 1 of 3
    to: 'shift-test-ride', // check 3 of 3: it needs an answer to go on, so the GIF ends on it
    showTo: true,
    out: 'docs/media/quick-check.gif',
  },
  'rear-derailleur': {
    open: ['door-tutorial', 'tutorial-adjust-rear-shifting'],
    garage: 'road-bike-stand',
    facts: { 'bike.category': 'road_gravel', 'bike.ebike': false, 'drive.gear_type': 'derailleur', 'drive.shifting': 'mechanical', 'drive.rear_speeds': 11 },
    hold: 'stand',
    answers: { 'drive.barrel_adjuster': 'derailleur' },
    from: 'clamp-in-stand', // step 1 of 10
    to: 'check-low-limit', // step 5: the GIF holds steps 1 to 4
    out: 'docs/media/rear-derailleur.gif',
  },
};
const D = DEMOS[process.argv.includes('--demo') ? process.argv[process.argv.indexOf('--demo') + 1] : 'quick-check'];
if (!D) throw new Error(`no such demo; the demos are: ${Object.keys(DEMOS).join(', ')}`);
const VIEWPORT = { width: 390, height: 844 };
const DWELL_MS = 2200; // how long a card stays on screen before the walk goes on
const END_BEFORE_S = 0.25; // the GIF ends this long before the `to` card appears, so its last picture is the card before

const arg = (name: string, dflt = '') => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] ?? dflt : dflt);
const flag = (name: string) => process.argv.includes(name);

type Mark = { name: string; t: number };

async function record(): Promise<Mark[]> {
  const server = createServer(async (req, res) => {
    let p = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    try {
      const body = await readFile(join(REPO, 'dist', p));
      res.writeHead(200, { 'Content-Type': TYPES[extname(p)] ?? 'application/octet-stream' }).end(body);
    } catch {
      res.writeHead(404).end();
    }
  }).listen(PORT);
  rmSync(WORK, { recursive: true, force: true });
  mkdirSync(WORK, { recursive: true });
  const browser = await chromium.launch({ headless: false });
  const marks: Mark[] = [];
  try {
    // The video is as big as the viewport: a bigger video only gets the page in its top-left corner.
    const context = await browser.newContext({
      viewport: VIEWPORT, deviceScaleFactor: 1, isMobile: true, hasTouch: true,
      recordVideo: { dir: WORK, size: VIEWPORT },
    });
    // a ripple at every tap, so the video shows what is pressed
    await context.addInitScript(() => {
      document.addEventListener('pointerdown', (e) => {
        const d = document.createElement('div');
        d.style.cssText = `position:fixed;left:${e.clientX - 22}px;top:${e.clientY - 22}px;width:44px;height:44px;border-radius:50%;`
          + 'background:rgba(30,30,30,.28);border:2px solid rgba(255,255,255,.85);pointer-events:none;z-index:2147483647;';
        document.documentElement.append(d);
        d.animate([{ transform: 'scale(.5)', opacity: 1 }, { transform: 'scale(1.5)', opacity: 0 }], { duration: 550, easing: 'ease-out' }).finished.then(() => d.remove());
      }, true);
    });
    const page = await context.newPage();
    const t0 = Date.now();
    const mark = (name: string) => {
      const t = (Date.now() - t0) / 1000;
      marks.push({ name, t });
      console.log(`  ${t < 10 ? ' ' : ''}${t.toFixed(1)} s  ${name}`);
    };
    page.on('pageerror', (e) => console.log(`PAGE ERROR: ${e}`));
    await page.goto(`http://localhost:${PORT}/`);
    await page.click('[data-test="notice-ok"]');
    await page.evaluate(({ id, facts }) => {
      const app = (window as any).__app;
      Object.assign(app.store.bike(id).facts, facts);
      app.store.save();
    }, { id: D.garage, facts: D.facts });
    await page.waitForTimeout(800);
    mark('start');
    for (const t of D.open) await page.click(`[data-test="${t}"]`);
    await page.click(`[data-test="pick-${D.garage}"]`);

    const view = async () => (await page.locator('#root').getAttribute('data-view')) ?? '';
    // A tap on "next" slides the card out first and only then renders the next one: wait for data-view to change.
    const left = (v: string) => page.waitForFunction((old) => document.getElementById('root')?.dataset.view !== old, v, { timeout: 1500 }).then(() => true, () => false);
    for (let guard = 0; guard < 80; guard++) {
      const v = await view();
      const [, kind, id] = v.split(':');
      if (kind !== 'card') {
        if (['exit', 'done', 'shop', 'todo', 'not-covered'].includes(kind)) {
          mark(kind);
          break;
        }
        // pre-steps: tools (stand ticked only when holding in it), the holding choice, a bike question, else the main button
        const stand = page.locator('[data-test="tool-bike-stand"]');
        if (kind === 'tools' && (await stand.count()) && ((await stand.getAttribute('aria-checked')) === 'true') !== (D.hold === 'stand')) await stand.click();
        const hold = page.locator(`[data-test="choice-${D.hold}"]`);
        const ans = kind === 'question' && D.answers[id] ? page.locator(`[data-test="answer-${D.answers[id]}"]`)
          : kind === 'keep' ? page.locator('[data-test="keep-skip"]') : null;
        await (await hold.count() ? hold : ans ?? page.locator('.qopts .opt, [data-test="start"], .cta .btn.next, .cta .btn.primary').first()).click();
        await left(v);
        continue;
      }
      mark(`card ${id}`);
      if (id === D.to) {
        if (D.showTo) {
          await page.waitForTimeout(DWELL_MS);
          mark('end');
        }
        break;
      }
      await page.waitForTimeout(DWELL_MS);
      const tap = D.taps?.[id];
      if (tap) {
        // a good answer moves on by itself after its check has flown (about 1.7 s)
        await page.click(`[data-test="btn-${tap}"]`);
        if (await page.waitForFunction((old) => document.getElementById('root')?.dataset.view !== old, v, { timeout: 4000 }).then(() => true, () => false)) continue;
      }
      // no Next on cards (owner, 2026-12-09): the down key goes on, pressed again while a tall card has text below
      if (!(await page.evaluate(() => !!(window as any).__app.journey?.screen().card?.nextEnabled))) throw new Error(`the card cannot go on at ${v}: add an answer for it, or end the walk before it`);
      for (let i = 0; i < 6; i++) {
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
        await page.keyboard.press('ArrowDown');
        if (await left(v)) break;
      }
    }
    const video = page.video();
    await context.close(); // writes the video
    if (video) renameSync(await video.path(), RAW);
  } finally {
    await browser.close();
    server.close();
  }
  await writeFile(TIMELINE, JSON.stringify(marks, null, 1));
  return marks;
}

function encode(marks: Mark[]): void {
  const find = (key: string) => {
    const m = marks.find((x) => x.name === key || x.name === `card ${key}`);
    if (!m) throw new Error(`no mark "${key}" in the timeline: ${marks.map((x) => x.name).join(', ')}`);
    return m.t;
  };
  const from = Math.max(0, find(arg('--from', D.from)) - Number(arg('--pad', '0.3')));
  const to = D.showTo && !flag('--to') ? find('end') : find(arg('--to', D.to)) - END_BEFORE_S;
  const out = resolve(REPO, arg('--out', D.out));
  mkdirSync(join(out, '..'), { recursive: true });
  const fps = arg('--fps', '12');
  const filter = `fps=${fps},scale=${arg('--width', '320')}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=${arg('--colors', '64')}:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle`;
  const r = spawnSync('ffmpeg', ['-y', '-v', 'error', '-ss', String(from), '-t', String(to - from), '-i', RAW, '-vf', filter, '-loop', '0', out], { stdio: 'inherit' });
  if (r.status !== 0) throw new Error('ffmpeg failed (is it on the PATH?)');
  console.log(`${out}: ${(statSync(out).size / 1e6).toFixed(2)} MB, ${(to - from).toFixed(1)} s (from ${from.toFixed(1)} to ${to.toFixed(1)})`);
}

if (!existsSync(join(REPO, 'dist/index.html'))) throw new Error('no dist/: run npm run build first');
const marks: Mark[] = flag('--reuse') ? JSON.parse(await readFile(TIMELINE, 'utf8')) : await record();
encode(marks);
