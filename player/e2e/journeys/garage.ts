// extras/garage-list: the garage's list: one row per bike with its picture, service light and km per month.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser } from 'playwright';
import { URL, SHOTS, click, view, shot_fail, standsStill, crashed, type E2eTest, type Result } from '../lib.js';

async function garageList(browser: Browser): Promise<Result> {
  const id = 'extras/garage-list';
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  const dir = join(SHOTS, 'portrait', 'garage-list');
  mkdirSync(dir, { recursive: true });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const expect = (ok: boolean, what: string) => ok || errors.push(what);
  const shot = (name: string) => page.screenshot({ path: join(dir, `${name}.png`) });
  // Everything was done ten weeks ago, the day the bike was added; the chain is due every 300 km.
  const added = new Date(Date.now() - 70 * 86400000).toISOString().slice(0, 10);
  const bike = (id: string, name: string, extra: object = {}) => ({ id, name, added, findings: [], done: { 'chain-care': [added], 'adjust-rear-shifting': [added] }, facts: {}, ...extra });
  const pace = (km: number) => [{ from: added, km }];
  const finding = (urgency: string) => ({ inspection: 'x', state: 'y', job: 'chain-care', urgency, source: 'z', date: added });
  const due = bike('due', 'Specialized Allez Elite', { pace: pace(600), spec: { model: 'specialized-allez-elite', year: 2020 } });
  const soon = bike('soon', 'Specialized Sirrus 2.0', { pace: pace(110), facts: { 'bike.colour': '#2e7d32' } });
  const none = bike('none', 'Specialized Turbo Como 3.0 IGH', { pace: pace(20), facts: { 'bike.colour': '#59616c', 'drive.gear_type': 'derailleur' } });
  const stop = bike('stop', 'The very long name of a bike that somebody typed', { pace: pace(600), facts: { 'drive.gear_type': 'derailleur', 'drive.shifting': 'mechanical' }, findings: [finding('do_not_ride')] });
  const fresh = bike('fresh', 'My bike');
  const used = bike('used', 'Bought used', { pace: pace(20), done: {} });
  const open = async (bikes: object[]) => {
    await page.goto(`${URL}robots.txt`);
    await page.evaluate((bikes) => localStorage.setItem('bike-app/v2', JSON.stringify({ version: 2, tools: [], notes: [], noticeSeen: true, textOnly: false, bikes })), bikes);
    await page.goto(URL);
    await page.waitForFunction(() => !!(window as any).__app);
    await page.locator('.tabbar button[data-tab="garage"]').click();
    if (bikes.length) await page.waitForFunction((n) => [...document.querySelectorAll<HTMLImageElement>('.scroll img.thumb')].filter((i) => i.naturalWidth).length === n, bikes.length, { timeout: 20000 }).catch(() => errors.push('not every bike has its picture'));
  };
  const line = (b: string, part: string) => page.locator(`[data-test="bike-${b}"] ${part}`).textContent({ timeout: 1000 }).catch(() => null);
  const says = async (b: string, km: string | null, light: string) => {
    const [k, l] = [await line(b, '.about'), await line(b, '.light')];
    expect(k === km && l === light, `the bike "${b}" says "${k}" and "${l}", not "${km}" and "${light}"`);
  };
  /** Boxes that cover each other or leave the screen: the km line, the service light and the name of every row. */
  const collisions = () => page.evaluate(() => {
    const bad: string[] = [];
    for (const row of document.querySelectorAll('.bikerow')) {
      const r = [...row.querySelectorAll('.about, .light, .nm')].map((e) => [e.className, e.getBoundingClientRect()] as const);
      for (const [n, a] of r) if (a.left < 0 || a.right > innerWidth) bad.push(`${n} leaves the screen`);
      r.forEach(([n, a], i) => r.slice(i + 1).forEach(([m, b]) => {
        if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) bad.push(`${n} on ${m}`);
      }));
    }
    const s = document.querySelector('.scroll')!;
    if (s.scrollWidth > s.clientWidth) bad.push('the list scrolls sideways');
    return bad.join(', ');
  });
  try {
    await open([due, soon, none]);
    await says('due', '600 km a month', 'Service due');
    await says('soon', '110 km a month', 'Service soon');
    await says('none', '20 km a month', 'Nothing due');
    const lights = await page.evaluate(() => [...document.querySelectorAll('.bikerow')].map((row) => {
      const [name, light, km] = ['.nm', '.light', '.about'].map((s) => row.querySelector(s)!.getBoundingClientRect());
      return Math.abs(light.left - name.left) < 1 && light.right < km.left;
    }));
    expect(lights.every(Boolean), `the service light is not at the left, before the km (${lights})`);
    // A row is the bike on the background: no card, no second background behind the picture, no badge, banner or hint.
    const boxes = await page.evaluate(() => {
      const bg = getComputedStyle(document.body).backgroundColor;
      return [...document.querySelectorAll('[data-test^="bike-"]')].filter((e) => {
        const s = getComputedStyle(e);
        return s.backgroundColor !== bg || s.borderTopWidth !== '0px' || s.borderTopLeftRadius !== '0px';
      }).length;
    });
    expect(boxes === 0, `${boxes} bikes are drawn as a card, not on the background`);
    expect(await page.locator('.bikes .badge, [data-test="red-banner"], .scroll > .lead').count() === 0, 'the list still has a badge, the red banner or the swipe hint');
    expect(await page.getByRole('button', { name: /^Specialized Allez Elite Service due 600 km a month$/ }).count() === 1, 'a row is not one button named by the bike, its light and its km');
    expect((await page.locator('[data-test="add-bike"]').textContent()) === 'Add another bike', 'the button below the bikes is not "Add another bike"');
    expect(!(await collisions()), `390 px: ${await collisions()}`);
    // The assistant button rests clear of the service lights, the km and "Add another bike".
    await standsStill(page, '[data-test="assistant"]');
    const under = await page.evaluate(() => {
      const a = document.querySelector('.assist')!.getBoundingClientRect();
      return [...document.querySelectorAll('.bikerow .light, .bikerow .about, [data-test="add-bike"]')].filter((e) => {
        const b = e.getBoundingClientRect();
        return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      }).map((e) => e.textContent).join(', ');
    });
    expect(!under, `the assistant button covers "${under}"`);
    await shot('01-three-bikes');

    // Swiping a row to the left still reveals Delete; a tap closes it, the next one opens the bike.
    const r = (await page.locator('[data-test="bike-due"]').boundingBox())!;
    const y = r.y + r.height / 2;
    expect(!(await page.locator('[data-test="delete-due"]').isVisible()), 'Delete shows before the swipe');
    // with the mouse: the row listens to pointer events, and in WebKit `swipe` plays touch events only
    await page.mouse.move(300, y);
    await page.mouse.down();
    await page.mouse.move(120, y, { steps: 8 });
    await page.mouse.up();
    await page.locator('[data-test="row-due"].open').waitFor({ timeout: 3000 }).catch(() => errors.push('a swipe to the left does not reveal Delete'));
    await shot('02-delete');
    await page.locator('[data-test="bike-due"]').click({ position: { x: 150, y: 60 } });
    expect(await page.locator('.swipe.open').count() === 0 && await view(page) === 'garage', 'a tap on the open row does not just close it');
    await click(page, 'bike-due');
    expect(await view(page) === 'bike:due', `a tap on the row does not open the bike (${await view(page)})`);

    // Do not ride; a bike without km per month, and one never serviced: a hollow ring and no green light.
    await open([stop, fresh, used]);
    await says('stop', '600 km a month', 'Do not ride');
    await says('fresh', null, 'Add km per month');
    await says('used', '20 km a month', 'Service not known yet');
    await shot('03-stop-and-new');
    await page.setViewportSize({ width: 320, height: 640 });
    expect(!(await collisions()), `320 px: ${await collisions()}`);
    await shot('04-narrow');
    await page.setViewportSize({ width: 844, height: 390 });
    expect(!(await collisions()), `landscape: ${await collisions()}`);
    await shot('05-landscape');
    await page.setViewportSize({ width: 390, height: 844 });

    await open([due]);
    await shot('06-one-bike');
    await open([]);
    expect((await page.locator('[data-test="add-bike"]').textContent()) === 'Add a bike', 'the button of an empty garage is not "Add a bike"');
    expect(/^No bikes yet/.test((await page.locator('.scroll > .lead').textContent({ timeout: 1000 }).catch(() => '')) ?? ''), 'an empty garage does not say "No bikes yet"');
    await shot('07-empty');
    return { id, ending: 'ok', expected: 'ok', error: errors.length ? errors.join('; ') : undefined };
  } catch (e: any) {
    await shot_fail(page, dir);
    return { id, ending: 'crashed', expected: 'ok', error: crashed(e) };
  } finally {
    await ctx.close();
  }
}

export const tests: E2eTest[] = [{ id: 'extras/garage-list', run: garageList }];
