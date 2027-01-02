// Shared by the runner (run.ts) and the journeys (journeys/*.ts): the check's result, the address of the served
// app, and the helpers that drive the page.

import { mkdirSync, readFileSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { join, resolve } from 'node:path';
import { runCheck } from '../../tools/lib/run.js';
import type { Browser, Page } from 'playwright';
import YAML from 'yaml';

export const REPO = resolve(import.meta.dirname, '../..');
/** The check, run once in memory: the expected endings and the bundle the app is compared with. */
export const CHECK = runCheck(REPO, { write: false });
if (!CHECK.bundle) { console.error('The check found errors; run npm run check.'); process.exit(2); }
const bi = process.argv.indexOf('--browser');
/** The browser the tests run in: `--browser webkit`, else chromium. */
export const BROWSER = bi >= 0 ? process.argv[bi + 1] ?? '' : 'chromium';
export const SHOTS = join(REPO, BROWSER === 'webkit' ? 'scratch/shots/e2e-webkit' : 'scratch/shots/e2e');
/** A free port, so test runs in several worktrees at once do not meet on one server; E2E_PORT picks one by hand. */
export const PORT = process.env.E2E_PORT ? Number(process.env.E2E_PORT) : await new Promise<number>((done, fail) => {
  const s = createServer().once('error', fail).listen(0, () => {
    const { port } = s.address() as AddressInfo;
    s.close(() => done(port));
  });
});
export const URL = `http://localhost:${PORT}/`;

export interface Result { id: string; ending: string; expected: string; error?: string }

/**
 * A browser test: its id (what `--only` matches) and the function that plays it. `notInWebkit`: why it is skipped
 * with `--browser webkit` (printed); without it the test runs there too.
 */
export interface E2eTest { id: string; run: (browser: Browser) => Promise<Result | Result[]>; notInWebkit?: string }

/** The page runs in WebKit (`npm run test:e2e -- --browser webkit`), not Chromium. */
export const inWebkit = (page: Page) => page.context().browser()?.browserType().name() === 'webkit';

export async function view(page: Page): Promise<string> {
  return (await page.locator('#root').getAttribute('data-view')) ?? '';
}

/** The screen once it is no longer `from`: the card column moves on only when its scroll has come to rest. */
export async function viewAfter(page: Page, from: string, ms = 3000): Promise<string> {
  const end = Date.now() + ms;
  let v = await view(page);
  while (v === from && Date.now() < end) {
    await page.waitForTimeout(100);
    v = await view(page);
  }
  return v;
}

/**
 * Waits until the card column rests: its scroll has not moved for 5 frames and the good answer's layers are gone.
 * In place of a fixed wait: WebKit on a slow machine draws about 14 frames a second, and its smooth scroll outlasts one.
 */
export async function columnRests(page: Page, ms = 5000): Promise<void> {
  await page.waitForFunction(() => {
    const w = window as any;
    const top = document.querySelector('.guide')?.scrollTop ?? 0;
    w.__rest = w.__rest?.top === top ? { top, still: w.__rest.still + 1 } : { top, still: 0 };
    return w.__rest.still >= 5 && !document.querySelector('.okwash, .okfly');
  }, undefined, { polling: 'raf', timeout: ms });
}

/**
 * Waits until an element stands still: the same box for 5 frames and no animation on it. "No animation" alone is
 * not enough: the app may start the next slide a frame later, and a grab would then miss it.
 */
export async function standsStill(page: Page, selector: string, ms = 3000): Promise<void> {
  await page.waitForFunction((sel) => {
    const w = window as any;
    const e = document.querySelector(sel);
    if (!e) return false;
    const r = e.getBoundingClientRect();
    const at = `${sel}@${r.left},${r.top},${r.width},${r.height}`;
    w.__still = w.__still?.at === at ? { at, n: w.__still.n + 1 } : { at, n: 0 };
    return w.__still.n >= 5 && !e.getAnimations().length;
  }, selector, { polling: 'raf', timeout: ms });
}

/**
 * Collects the page's errors and console errors in `errors`. The console's Content-Security-Policy errors are left
 * out: the runner reports the app's own violations and knows which are not the app's (run.ts).
 */
export function watchErrors(page: Page, errors: string[]): void {
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('Content Security Policy')) errors.push(m.text()); });
}

/**
 * Adds CSS for a test, as a constructed style sheet: the Content-Security-Policy blocks a <style> tag
 * (`page.addStyleTag`). `removeStyle(page, part)` takes away each sheet added so whose rules contain `part`.
 */
export async function addStyle(page: Page, css: string): Promise<void> {
  await page.evaluate((css) => {
    const s = new CSSStyleSheet();
    s.replaceSync(css);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, s];
  }, css);
}

export async function removeStyle(page: Page, part: string): Promise<void> {
  await page.evaluate((part) => {
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => ![...s.cssRules].some((r) => r.cssText.includes(part)));
  }, part);
}

export async function click(page: Page, test: string): Promise<void> {
  await page.locator(`[data-test="${test}"]`).first().click();
}

/** Taps an answer of the card: a tutorial card has its answers in the sheet its chip opens. */
export async function answer(page: Page, id: string): Promise<void> {
  if (!(await page.locator(`[data-test="btn-${id}"]`).count())) await click(page, 'ask-chip');
  await click(page, `btn-${id}`);
}

/**
 * The next card by the down key (cards have no Next button). The key first shows the rest of a
 * card taller than the text box, so it is pressed until the screen changes. Returns the screen it ends on.
 */
export async function nextCard(page: Page): Promise<string> {
  const from = await view(page);
  for (let i = 0; i < 6; i++) {
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press('ArrowDown');
    const v = await viewAfter(page, from, 700);
    if (v !== from) return v;
  }
  return from;
}

/** The current card as core gives it (`window.__app`), or null on another screen. */
export async function cardNow(page: Page): Promise<any> {
  return page.evaluate(() => {
    const s = (window as any).__app.journey?.screen();
    return s?.kind === 'card' ? s.card : null;
  });
}

export type TouchSend = (type: 'touchStart' | 'touchMove' | 'touchEnd', p?: [number, number]) => Promise<void>;

/**
 * One finger on the touch screen, for the swipe tests: `touch('touchStart', [x, y])`, `touch('touchMove', [x, y])`,
 * `touch('touchEnd')`, then `done()`.
 *
 * Chromium: the browser's own touch events (CDP), and the browser scrolls with them; headless Chrome does not snap
 * after them, so the card column settles by itself once the box is still (`ui/flow.ts`).
 *
 * WebKit has no way to send a moving touch (Playwright offers only a tap, and WebKit on Windows does not scroll by
 * touch), so the page plays it: touch events dispatched on the element under the finger (no pointer events), and the
 * scroll box under it moved by `scrollBy` as far as the finger moves, unless a touchmove listener prevents that.
 * WebKit's own snap at the end of a gesture cannot be played: snapping is off from the touch until the box has been
 * still for 0.5 s after the finger lifts, so the card column settles by itself as in Chromium. (Snapping back on at
 * once would not do: WebKit then snaps back to the card it was on before, whichever is nearer.)
 */
export async function finger(page: Page): Promise<{ touch: TouchSend; done: () => Promise<void> }> {
  if (!inWebkit(page)) {
    const cdp = await page.context().newCDPSession(page);
    return {
      touch: async (type, p) => { await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p[0], y: p[1] }] : [] }); },
      done: () => cdp.detach(),
    };
  }
  const touch: TouchSend = (type, p) => page.evaluate(([type, x, y]) => {
    // (no named functions in here: tsx wraps those with a helper the page does not have)
    const w = window as any;
    if (type === 'touchStart') {
      const target = document.elementFromPoint(x, y) ?? document.body;
      let box: HTMLElement | null = getComputedStyle(target).touchAction === 'none' ? null : target as HTMLElement;
      while (box && !(/auto|scroll/.test(getComputedStyle(box).overflowY) && box.scrollHeight > box.clientHeight)) box = box.parentElement;
      // a box whose snapping is still off from the last touch keeps it off
      const was = w.__resnap;
      if (was) {
        clearInterval(was.id);
        if (was.box !== box) was.box.style.scrollSnapType = was.snap;
        w.__resnap = null;
      }
      w.__finger = { target, box, x, y, snap: was?.box === box ? was.snap : box?.style.scrollSnapType ?? '' };
      if (box) box.style.scrollSnapType = 'none';
    }
    const f = w.__finger;
    if (!f) return;
    const end = type === 'touchEnd';
    const dy = end ? 0 : f.y - y;
    if (!end) Object.assign(f, { x, y });
    const doc = document as any;
    const here = doc.createTouchList(doc.createTouch(window, f.target, 1, f.x, f.y, f.x, f.y));
    const none = doc.createTouchList();
    const ev = new TouchEvent(type.toLowerCase(), { bubbles: true, cancelable: true, composed: true, touches: end ? none : here, targetTouches: end ? none : here, changedTouches: here });
    f.target.dispatchEvent(ev);
    if (type === 'touchMove' && f.box && !ev.defaultPrevented) f.box.scrollBy({ top: dy, behavior: 'instant' });
    if (end && f.box) {
      const r = (w.__resnap = { box: f.box, snap: f.snap, top: f.box.scrollTop, still: 0, id: 0 });
      r.id = window.setInterval(() => {
        r.still = r.box.scrollTop === r.top ? r.still + 1 : 0;
        r.top = r.box.scrollTop;
        if (r.still < 5) return;
        clearInterval(r.id);
        r.box.style.scrollSnapType = r.snap;
        w.__resnap = null;
      }, 100);
    }
    if (end) w.__finger = null;
  }, [type, p?.[0] ?? 0, p?.[1] ?? 0] as const);
  return { touch, done: async () => undefined };
}

/** A one-finger drag by touch, like a thumb, for the swipe tests (`finger`). Waits for nothing after it: the caller
 * waits for what the swipe should do (`viewAfter`, `columnRests`). */
export async function swipe(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  const { touch, done } = await finger(page);
  await touch('touchStart', from);
  for (let i = 1; i <= 8; i++) await touch('touchMove', [from[0] + ((to[0] - from[0]) * i) / 8, from[1] + ((to[1] - from[1]) * i) / 8]);
  await touch('touchEnd');
  await done();
}

/**
 * Opens, by a link, the profile journey's first tutorial card with problem answers, none picked yet (a tutorial
 * never waits for a tap, so the next card is always one move away). Returns the card's view name.
 */
export async function openTutorialCard(page: Page): Promise<string> {
  const { Content } = await import('../../core/content.js');
  const { walkProfile, worldOf } = await import('../test/helpers.js');
  const c = new Content(JSON.parse(CHECK.bundle!));
  const p = YAML.parse(readFileSync(join(REPO, 'profiles/road-bike-stand.yaml'), 'utf8')).profile;
  let rec: any;
  let want = '';
  walkProfile(c, p, p.journeys[0], (j) => {
    const s = j.screen();
    if (rec || s.kind !== 'card' || s.card.flowKind !== 'tutorial' || !s.card.buttons.length || s.card.chosen !== undefined) return;
    rec = j.recording();
    want = `journey:card:${s.card.id}`;
  }, worldOf(p));
  if (!rec) throw new Error('the profile journey has no tutorial card with problem answers');
  await openRecording(page, rec);
  return want;
}

/**
 * Opens a journey by its link: `act` drives a fresh journey from `world` and `start` (plain JSON, as `core/journey.ts`
 * takes them) to the screen wanted. `bundle`: other content than the repo's, which the page then loads too. Returns
 * that screen's view name.
 */
export async function openJourney(page: Page, world: any, start: any, act: (j: any) => void, bundle = CHECK.bundle!): Promise<string> {
  const { Content } = await import('../../core/content.js');
  const { Journey } = await import('../../core/journey.js');
  const j = new Journey(new Content(JSON.parse(bundle)), world, start);
  act(j);
  const s = j.screen();
  if (bundle !== CHECK.bundle) await page.route('**/bundle.json', (r) => r.fulfill({ contentType: 'application/json', body: bundle }));
  await openRecording(page, j.recording(), bundle);
  return `journey:${s.kind}:${s.kind === 'card' ? s.card.id : s.kind === 'question' ? s.key : ''}`;
}

/** Opens a recording by its link, on an empty garage with the notice seen. */
async function openRecording(page: Page, rec: any, bundle = CHECK.bundle!): Promise<void> {
  const { encodeLink } = await import('../../core/link.js');
  await page.goto(URL);
  await page.evaluate(() => localStorage.setItem('bike-app/v2', JSON.stringify({ version: 2, bikes: [], tools: [], notes: [], noticeSeen: true, textOnly: false })));
  await page.goto('about:blank');
  await page.goto(encodeLink(URL, rec, JSON.parse(bundle).content_hash));
  await page.waitForFunction(() => !!(window as any).__app);
}

/** A crash's first line, where in the journey files it happened, and Playwright's call log (what it waited for). */
export function crashed(e: any): string {
  const at = String(e?.stack ?? '').split('\n').find((l) => /journeys[\\/][\w-]+\.ts:\d+/.test(l))?.match(/[\w-]+\.ts:\d+/)?.[0];
  const [first, ...rest] = String(e?.message ?? e).split('\n');
  const log = rest.map((l) => l.trim()).filter(Boolean).slice(0, 12).map((l) => `\n    ${l}`).join('');
  return `${first}${at ? ` (${at})` : ''}${log}`;
}

export async function shot_fail(page: Page, dir: string): Promise<void> {
  await page.screenshot({ path: join(dir, 'failed.png') }).catch(() => undefined);
}

/** What a test of the garage gets: a phone with the app open on the garage's list, and a place to collect what is wrong. */
export interface Garage {
  page: Page;
  expect(ok: boolean, what: string): void;
  shot(name: string): Promise<unknown>;
  /** the text of the element with this data-test, '' when it is not there */
  text(test: string): Promise<string>;
  /** the bike as the browser has stored it */
  stored(bike: string): Promise<any>;
  /** waits until the page says so; false after 5 s. A function, never a string: the app's Content-Security-Policy blocks those */
  until<A>(is: (arg: A) => unknown, arg?: A): Promise<boolean>;
}

/** Plays a test on a garage with these bikes; page errors fail it. */
export async function onGarage(browser: Browser, id: string, bikes: object[], run: (g: Garage) => Promise<void>, more: { textOnly?: boolean; motion?: boolean } = {}): Promise<Result> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: more.motion ? 'no-preference' : 'reduce' });
  const page = await ctx.newPage();
  const dir = join(SHOTS, 'portrait', id.replace('extras/', ''));
  mkdirSync(dir, { recursive: true });
  const errors: string[] = [];
  watchErrors(page, errors);
  try {
    await page.goto(`${URL}robots.txt`);
    await page.evaluate(([bikes, textOnly]) => localStorage.setItem('bike-app/v2', JSON.stringify({ version: 2, tools: [], notes: [], noticeSeen: true, textOnly, bikes })), [bikes, !!more.textOnly] as const);
    await page.goto(URL);
    await page.waitForFunction(() => !!(window as any).__app);
    await page.locator('.tabbar button[data-tab="garage"]').click();
    await run({
      page,
      expect: (ok, what) => { if (!ok) errors.push(what); },
      shot: (name) => page.screenshot({ path: join(dir, `${name}.png`) }),
      text: async (test) => ((await page.locator(`[data-test="${test}"]`).first().textContent({ timeout: 2000 }).catch(() => null)) ?? '').trim(),
      stored: (bike) => page.evaluate((b) => JSON.parse(localStorage.getItem('bike-app/v2')!).bikes.find((x: any) => x.id === b), bike),
      until: (is, arg) => page.waitForFunction(is as any, arg, { timeout: 5000 }).then(() => true, () => false),
    });
    return { id, ending: 'ok', expected: 'ok', error: errors.length ? errors.join('; ') : undefined };
  } catch (e: any) {
    await shot_fail(page, dir);
    return { id, ending: 'crashed', expected: 'ok', error: [crashed(e), ...errors].join('; ') };
  } finally {
    await ctx.close();
  }
}
