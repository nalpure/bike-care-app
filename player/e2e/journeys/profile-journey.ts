// road-bike-stand/chain-falls-off-on-test-ride: one profile journey with the 3D view, portrait and landscape.
// It must end where the check (run in memory, nothing read from build/) says it ends.
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import YAML from 'yaml';
import type { Browser, Page } from 'playwright';
import { URL, REPO, CHECK, SHOTS, addStyle, watchErrors, click, view, answer, nextCard, cardNow, type E2eTest, type Result } from '../lib.js';

/** The profile journey of the browser run: the old version of the gears guide with a stand, ending on the unsafe stop of the test ride. */
const JOURNEY = { profile: 'road-bike-stand', id: 'chain-falls-off-on-test-ride' };

function expectedEndings(): Map<string, string> {
  const out = new Map<string, string>();
  for (const [id, p] of CHECK.profiles) for (const r of p.results) out.set(`${id}|${r.title}`, r.ending);
  return out;
}

/** Plays the profile journey (on the profile's test bike) to its end and says where it ended. */
async function walk(page: Page, p: any, j: any, shotDir: string): Promise<{ ending: string; error?: string }> {
  let n = 0;
  const shot = async (name: string) => page.screenshot({ path: join(shotDir, `${String(++n).padStart(2, '0')}-${name.replace(/[^a-z0-9-]+/gi, '_')}.png`) });
  const kind = j.start.tutorial ? 'tutorial' : 'diagnosis';
  await click(page, `door-${kind}`);
  await click(page, `${kind}-${j.start[kind]}`);
  await shot('pick');
  await click(page, `pick-${p.id}`);
  let lastCard = '';
  for (let guard = 0; guard < 200; guard++) {
    const v = await view(page);
    const [, kind, id] = v.split(':');
    await shot(`${kind}${id ? `-${id}` : ''}`);
    if (kind === 'intro') {
      await click(page, 'intro-start');
    } else if (kind === 'keep') {
      await click(page, 'keep-skip');
    } else if (kind === 'made-for') {
      await click(page, 'made-for-start');
    } else if (kind === 'question') {
      const ans = p.answers?.[id];
      if (ans === undefined) return { ending: 'incomplete profile', error: `question ${id}` };
      await click(page, `answer-${ans}`);
    } else if (kind === 'position') {
      await click(page, `pos-${j.params?.pos}`);
    } else if (kind === 'choice') {
      await click(page, `choice-${Object.values<any>(j.choices ?? {})[0]}`);
    } else if (kind === 'tools') {
      // The tools screen: needed tools are plain tiles that cannot be ticked, helpful ones can;
      // the i in a tile's corner opens what the tool is.
      const needed = await page.locator('[data-test^="need-"]').count();
      if (!needed) return { ending: 'tools', error: 'the tools screen shows no needed tool tile (data-test need-<id>)' };
      if (await page.locator('[data-test^="need-"][role="checkbox"]').count()) return { ending: 'tools', error: 'a needed tool can be ticked' };
      const info = page.locator('[data-test^="info-"]').first();
      if (!(await info.count())) return { ending: 'tools', error: 'a tool tile has no i button (data-test info-<id>)' };
      await info.click();
      if (!(await page.locator('[data-test="tool-info"]').count())) return { ending: 'tools', error: 'the i button opens no sheet (data-test tool-info)' };
      await shot('tools-info');
      await click(page, 'tool-info-close');
      if (await page.locator('[data-test="tool-info"]').count()) return { ending: 'tools', error: 'the tool sheet did not close' };
      for (const el of await page.locator('[data-test^="tool-"]').all()) {
        const tool = (await el.getAttribute('data-test'))!.slice(5);
        const on = (await el.getAttribute('aria-checked')) === 'true';
        if (on !== (p.tools ?? []).includes(tool)) await el.click();
      }
      await shot('tools-ticked');
      // Every Next in a flow has one look.
      if (!(await page.locator('[data-test="tools-ok"].next').count())) return { ending: 'tools', error: 'Next on the tools screen is not the flow\'s Next' };
      await click(page, 'tools-ok');
    } else if (kind === 'card') {
      lastCard = id;
      const flow = await page.locator('article.step').getAttribute('data-flow');
      const sees = flow === 'tutorial' ? j.tutorial_sees ?? {} : j.sees ?? {};
      const want = sees[id];
      if ((await cardNow(page))?.chosen === undefined && want !== undefined) {
        await answer(page, want);
        await shot(`card-${id}-tapped`);
        // An exit, or a tap that moved on by itself (an inspection without a default).
        if ((await view(page)) !== v) continue;
      }
      if (!(await cardNow(page))?.nextEnabled) return { ending: 'incomplete profile', error: `blocked at ${id}` };
      if ((await nextCard(page)) === v) return { ending: `stuck at ${id}`, error: 'the down key did not go on to the next screen' };
    } else if (kind === 'exit') {
      const exitKind = await page.locator('h1.h2q').textContent();
      const kindId = ({ 'Do not ride': 'unsafe', 'Not supported yet': 'not_covered', 'Not needed': 'not_needed', 'A shop has to do this': 'shop_only' } as any)[exitKind ?? ''];
      return { ending: kindId === 'not_needed' ? `not needed at ${lastCard}` : lastCard ? `exit (${kindId}) at ${lastCard}` : `${kindId} before the first step` };
    } else if (kind === 'job') {
      await click(page, j.job_choice === 'diy' ? 'diy' : 'shop');
    } else {
      return { ending: `unexpected screen ${v}` };
    }
  }
  return { ending: 'too many screens' };
}

/** The profile journey with the 3D view, in both orientations. */
async function journey(browser: Browser): Promise<Result[]> {
  const expected = expectedEndings();
  const jid = `${JOURNEY.profile}/${JOURNEY.id}`;
  const p = YAML.parse(readFileSync(join(REPO, 'profiles', `${JOURNEY.profile}.yaml`), 'utf8')).profile;
  const j = p.journeys.find((x: any) => x.id === JOURNEY.id);
  const results: Result[] = [];
  for (const orient of ['portrait', 'landscape'] as const) {
    const size = orient === 'portrait' ? { width: 390, height: 844 } : { width: 844, height: 390 };
    const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    const errors: string[] = [];
    watchErrors(page, errors);
    await page.goto(URL);
    const dir = join(SHOTS, orient, `${p.id}__${j.id}`);
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    await click(page, 'notice-ok');
    // Toasts would cover the next screens in these fast clicks.
    await addStyle(page, '.toast { display: none !important; }');
    await page.screenshot({ path: join(dir, '00-home.png') });
    const r = await walk(page, p, j, dir).catch((e) => ({ ending: 'crashed', error: String(e?.message ?? e).split('\n')[0] }));
    if (orient === 'portrait') {
      const exp = expected.get(`${p.id}|${j.title}`) ?? '(not in report)';
      results.push({ id: jid, ending: r.ending, expected: exp, error: r.error ?? (errors.length ? errors.join('; ') : undefined) });
    } else if (r.error || errors.length) {
      results.push({ id: `${jid} (landscape)`, ending: r.ending, expected: r.ending, error: r.error ?? errors.join('; ') });
    }
    await ctx.close();
  }
  return results;
}

export const tests: E2eTest[] = [{ id: `${JOURNEY.profile}/${JOURNEY.id}`, run: journey }];
