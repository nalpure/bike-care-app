// Shared by the runner (run.ts) and the journeys (journeys/*.ts): the check's result, the address of the served
// app, and the helpers that drive the page.

import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { runCheck } from '../../tools/lib/run.js';
import type { Browser, Page } from 'playwright';
import YAML from 'yaml';

export const REPO = resolve(import.meta.dirname, '../..');
/** The check, run once in memory: the expected endings and the bundle the app is compared with. */
export const CHECK = runCheck(REPO, { write: false });
if (!CHECK.bundle) { console.error('The check found errors; run npm run check.'); process.exit(2); }
export const SHOTS = join(REPO, 'scratch/shots/e2e');
/** E2E_PORT: another port, when agents in other worktrees run their browser tests at the same time */
export const PORT = Number(process.env.E2E_PORT ?? 4179);
export const URL = `http://localhost:${PORT}/`;

export interface Result { id: string; ending: string; expected: string; error?: string }

/** A browser test: its id (what `--only` matches) and the function that plays it. */
export interface E2eTest { id: string; run: (browser: Browser) => Promise<Result | Result[]> }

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

/**
 * A one-finger drag by touch (the browser's own touch events, like a thumb), for the swipe tests.
 * The text box scrolls with it; headless Chrome does not snap after these events, so the card
 * column settles by itself once the box is still (`ui/flow.ts`).
 */
export async function swipe(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const send = (type: string, p?: [number, number]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p[0], y: p[1] }] : [] });
  await send('touchStart', from);
  for (let i = 1; i <= 8; i++) await send('touchMove', [from[0] + ((to[0] - from[0]) * i) / 8, from[1] + ((to[1] - from[1]) * i) / 8]);
  await send('touchEnd');
  await cdp.detach();
  await page.waitForTimeout(150);
}

/**
 * Opens, by a link, the profile journey's first tutorial card with problem answers, none picked yet (a tutorial
 * never waits for a tap, so the next card is always one move away). Returns the card's view name.
 */
export async function openTutorialCard(page: Page): Promise<string> {
  const { Content } = await import('../../core/content.js');
  const { walkProfile, worldOf } = await import('../test/helpers.js');
  const { encodeLink } = await import('../../core/link.js');
  const bundle = JSON.parse(CHECK.bundle!);
  const c = new Content(bundle);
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
  await page.goto(URL);
  await page.evaluate(() => localStorage.setItem('bike-app/v2', JSON.stringify({ version: 2, bikes: [], tools: [], notes: [], noticeSeen: true, textOnly: false })));
  await page.goto('about:blank');
  await page.goto(encodeLink(URL, rec, bundle.content_hash));
  await page.waitForFunction(() => !!(window as any).__app);
  return want;
}

/** A crash's first line and where in the journey files it happened. */
export function crashed(e: any): string {
  const at = String(e?.stack ?? '').split('\n').find((l) => /journeys[\\/][\w-]+\.ts:\d+/.test(l))?.match(/[\w-]+\.ts:\d+/)?.[0];
  return `${String(e?.message ?? e).split('\n')[0]}${at ? ` (${at})` : ''}`;
}

export async function shot_fail(page: Page, dir: string): Promise<void> {
  await page.screenshot({ path: join(dir, 'failed.png') }).catch(() => undefined);
}
