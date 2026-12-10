// extras/link: a link to a card opens it read-only; a link made with other content warns.
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import YAML from 'yaml';
import type { Browser } from 'playwright';
import { URL, REPO, CHECK, SHOTS, click, view, nextCard, shot_fail, crashed, type E2eTest, type Result } from '../lib.js';

/**
 * A link to a card in the middle of a flow (recorded in Node with the engine) opens that card, and
 * tapping on never reaches localStorage. A link made with other content warns; closing the flow loads
 * the page again without the link; `?dev` shows "Copy link", which copies the link of the screen.
 */
async function link(browser: Browser): Promise<Result> {
  const id = 'extras/link';
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce', permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const dir = join(SHOTS, 'portrait', 'link');
  mkdirSync(dir, { recursive: true });
  const expect = (ok: boolean, what: string) => ok || errors.push(what);
  try {
    // The recording of a profile journey: the state at its third tutorial card that Next can leave.
    const { Content } = await import('../../../core/content.js');
    const { walkProfile, worldOf } = await import('../../test/helpers.js');
    const { encodeLink } = await import('../../../core/link.js');
    const bundle = JSON.parse(CHECK.bundle!);
    const c = new Content(bundle);
    const p = YAML.parse(readFileSync(join(REPO, 'profiles/road-bike-stand.yaml'), 'utf8')).profile;
    let seen = 0;
    let last = '';
    let rec: any;
    let want = '';
    walkProfile(c, p, p.journeys[0], undefined, worldOf(p), (j) => {
      const s = j.screen();
      if (s.kind !== 'card' || s.card.flowKind !== 'tutorial' || s.card.id === last || !s.card.nextEnabled) return;
      last = s.card.id;
      if (!rec && ++seen === 3) {
        rec = j.recording();
        want = `journey:card:${s.card.id}`;
      }
    });
    if (!rec) throw new Error('the profile journey has no third card to link to');
    const home = URL;
    const linkTo = (hash: string) => encodeLink(home, rec, hash);
    const here = linkTo(bundle.content_hash);

    const garage = JSON.stringify({ version: 2, bikes: [{ id: 'k1', name: 'Known bike', facts: { gears: 9 }, findings: [], added: '2026-01-01', done: {} }], tools: ['hex-key'], notes: [], noticeSeen: true, textOnly: true });
    const stored = () => page.evaluate(() => localStorage.getItem('bike-app/v2'));
    const toast = () => page.locator('.toast:not([hidden])').textContent({ timeout: 4000 }).catch(() => null);
    await page.goto(home);
    await page.evaluate((g) => localStorage.setItem('bike-app/v2', g), garage);

    // 1. the link opens the same card; Next goes on and nothing is saved
    await page.goto('about:blank');
    await page.goto(here);
    await page.waitForFunction(() => !!(window as any).__app);
    expect(await view(page) === want, `the link did not open its card (${await view(page)}, wanted ${want})`);
    expect(await page.locator('[data-test="copy-link"]').count() === 0, 'Copy link shows without ?dev');
    expect(await page.evaluate(() => (window as any).__app.replay) === true, 'the app is not in replay mode');
    expect(await page.locator('.toast:not([hidden])').count() === 0, 'a link made with this content showed a warning');
    // Swiping is taught once: until the first move the card says how, on a phone with a swipe.
    const teach = page.locator('[data-test="teach"]');
    expect(await teach.isVisible() && /^Swipe up for the next step$/.test(((await teach.innerText()) ?? '').trim()), `no "Swipe up for the next step" before the first move (${await teach.count() ? await teach.innerText() : 'none'})`);
    await page.screenshot({ path: join(dir, '01-card.png') });
    const after = await nextCard(page);
    expect(after !== want, 'the down key did not go on in the replayed flow');
    expect(!(await teach.isVisible()), 'the swipe hint still shows after the first move');
    expect(await stored() === garage, 'tapping on in a replayed flow changed localStorage');

    // 2. a link made with other content, pasted into the open tab (only the hash changes)
    await page.evaluate((h) => (location.hash = h), '#r=' + linkTo('other-content').split('#r=')[1]);
    const warning = await toast();
    expect(!!warning && /different content/.test(warning), `no warning for a link made with other content (${warning})`);
    expect(await view(page) === want, `the pasted link did not open its card (${await view(page)})`);
    expect(await stored() === garage, 'opening a link changed localStorage');

    // 3. closing the replayed flow (after its question) loads the page without the link
    await click(page, 'close');
    await click(page, 'confirm-ok');
    await page.waitForFunction(() => !location.hash && !!(window as any).__app);
    expect(await view(page) === 'home', `closing the flow did not end on home (${await view(page)})`);
    expect(await page.evaluate(() => (window as any).__app.replay) === false, 'the app is still in replay mode after closing');
    expect(await stored() === garage, 'closing the replayed flow changed localStorage');

    // 4. a link that cannot be read: a toast, home, still read-only
    await page.goto('about:blank');
    await page.goto(`${home}#r=not-a-link`);
    await page.waitForFunction(() => !!(window as any).__app);
    expect(await view(page) === 'home', `a broken link did not open home (${await view(page)})`);
    expect(!!(await toast()), 'a broken link showed no toast');
    expect(await stored() === garage, 'a broken link changed localStorage');

    // 5. ?dev: the query stays in the address, "Copy link" copies the link of this screen, without ?dev
    await page.goto('about:blank');
    await page.goto(`${home}?dev#r=${here.split('#r=')[1]}`);
    await page.waitForFunction(() => !!(window as any).__app);
    expect(await view(page) === want, `the link did not open its card with ?dev (${await view(page)})`);
    expect(await page.evaluate(() => location.search) === '?dev', '?dev was lost from the address');
    await click(page, 'copy-link');
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied === here, `Copy link did not copy this screen's link (${copied.slice(0, 80)})`);
    expect(await stored() === garage, '?dev with a link changed localStorage');
    return { id, ending: 'ok', expected: 'ok', error: errors.length ? errors.join('; ') : undefined };
  } catch (e: any) {
    await shot_fail(page, dir);
    return { id, ending: 'crashed', expected: 'ok', error: crashed(e) };
  } finally {
    await ctx.close();
  }
}

export const tests: E2eTest[] = [{ id: 'extras/link', run: link }];
