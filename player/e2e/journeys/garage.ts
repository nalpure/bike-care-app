// extras/garage: the bike page. A bike added as a catalog model shows its systems with what is known; a system
// opens with its values, its parts and where each came from; a part's name is typed; the frame colour is one swatch
// that opens the colour picker; a new bike is almost empty and says the app learns it as you fix it.
// extras/garage-list: the garage's list: one row per bike with its picture, km per month, facts known and service light.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser } from 'playwright';
import { URL, SHOTS, click, view, shot_fail, standsStill, crashed, type E2eTest, type Result } from '../lib.js';

async function garage(browser: Browser): Promise<Result> {
  const id = 'extras/garage';
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  const dir = join(SHOTS, 'portrait', 'garage');
  mkdirSync(dir, { recursive: true });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const expect = (ok: boolean, what: string) => ok || errors.push(what);
  const shot = (name: string) => page.screenshot({ path: join(dir, `${name}.png`) });
  const text = async (test: string) => ((await page.locator(`[data-test="${test}"]`).first().textContent({ timeout: 3000 }).catch(() => null)) ?? '').trim();
  const count = (sel: string) => page.locator(sel).count();
  const stored = (bike: string) => page.evaluate((b) => JSON.parse(localStorage.getItem('bike-app/v2')!).bikes.find((x: any) => x.id === b), bike);
  try {
    // A Corvana Strada SL 3 from 2022 (content/models.yaml) with a colour and one answer from a guide, and a new bike.
    const data = {
      version: 2, tools: [], notes: [], noticeSeen: true, textOnly: false,
      bikes: [
        {
          id: 's1', name: 'My road bike', added: '2026-12-01', findings: [], done: {},
          facts: { 'bike.colour': '#c0392b', 'drive.barrel_adjuster': 'derailleur' },
          from: { 'drive.barrel_adjuster': { date: '2026-12-03', flow: 'adjust-rear-shifting' } },
          spec: { model: 'corvana-strada-sl3', year: 2022, size: '56' },
        },
        { id: 'n1', name: 'New bike', added: '2026-12-01', findings: [], done: {}, facts: {} },
      ],
    };
    await page.goto(`${URL}robots.txt`);
    await page.evaluate((d) => localStorage.setItem('bike-app/v2', JSON.stringify(d)), data);
    await page.goto(URL);
    await page.waitForFunction(() => !!(window as any).__app);
    await page.locator('.tabbar button[data-tab="garage"]').click();
    await click(page, 'bike-s1');

    // Components, Geometry, Service; who the bike is under its name; one row per system, with what is known.
    const tabs = await page.locator('[role="tab"]').allTextContents();
    expect(tabs.join(',') === 'Components,Geometry,Service', `the tabs are not Components, Geometry, Service (${tabs})`);
    expect(await text('header') === 'Corvana Strada SL 3 · 2022 · Road or gravel bike', `the header line is "${await text('header')}"`);
    const systems = await page.locator('[data-test^="system-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-test')));
    expect(systems.join(',') === 'system-frame,system-cockpit,system-gears,system-brakes,system-wheels', `the systems are ${systems} (no E-system on a bike without a motor)`);
    expect((await text('summary-gears')).startsWith('Chain and derailleur · With a cable'), `the Gears row says "${await text('summary-gears')}"`);
    const dot = await page.locator('[data-test="summary-frame"] .cdot').evaluate((e) => getComputedStyle(e).backgroundColor).catch(() => 'none');
    expect(dot === 'rgb(192, 57, 43)', `the Frame row shows no swatch of the frame colour (${dot})`);
    expect(await count('[data-test="learns"]') === 0, 'a bike with known parts says the app still has to learn it');
    await shot('01-components');

    // A system: its values with where each came from, its parts; a part the known values rule out is not there.
    await click(page, 'system-gears');
    expect(await count('[data-test="system-page-gears"]') === 1, 'tapping Gears did not open it');
    expect(await text('src-drive.barrel_adjuster') === 'You said so in "Adjust the rear gears", 3 Dec', `the barrel adjuster's source is "${await text('src-drive.barrel_adjuster')}"`);
    expect(await text('src-drive.gear_type') === 'From the Corvana Strada SL 3 spec', `the gear type's source is "${await text('src-drive.gear_type')}"`);
    expect(await count('[data-test="row-drive.hub_gear_model"]') === 0, 'a bike with a derailleur shows a hub gear');
    await shot('02-gears');
    // Back closes the system first, then leaves the page.
    await page.locator('.wh button[aria-label="Back"]').click();
    expect(await count('[data-test="system-gears"]') === 1 && await view(page) === 'bike:s1',`Back on Gears did not return to the systems (${await view(page)})`);

    // The frame colour: one swatch that opens the full picker, no preset colours.
    await click(page, 'system-frame');
    expect(await count('[data-test^="colour-"]') === 0, 'preset colour swatches are still there');
    await page.locator('[data-test="colour"]').fill('#2e7d32');
    await page.locator('[data-test="colour"]').blur(); // the picker closes (player/CLAUDE.md, browser tests)
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('bike-app/v2')!).bikes[0].facts['bike.colour'] === '#2e7d32', null, { timeout: 3000 }).catch(() => undefined);
    const s1 = await stored('s1');
    expect(s1.facts['bike.colour'] === '#2e7d32' && !!s1.from?.['bike.colour']?.date && !s1.from['bike.colour'].flow, `the picked colour was not stored as typed today (${JSON.stringify([s1.facts['bike.colour'], s1.from?.['bike.colour']])})`);
    await shot('03-frame');

    // Wheel size is under Wheels, not under Geometry.
    await click(page, 'system-back');
    await click(page, 'system-wheels');
    expect(await count('[data-test="row-geometry.wheel_bsd_mm"]') === 1, 'Wheels does not show the wheel size');
    await click(page, 'tab-geometry');
    expect(await count('[data-test="row-geometry.wheel_bsd_mm"]') === 0, 'Geometry still shows the wheel size');
    expect(await count('[data-test="row-geometry.stack_mm"]') === 1, 'Geometry lost the stack');
    expect(await count('[data-test="geometry-used"]') === 1, 'Geometry does not say that the picture is drawn from a complete table');

    // A new bike: quiet rows and one line saying the app learns it; typing a part's name keeps it.
    await page.locator('.wh button[aria-label="Back"]').click();
    await click(page, 'bike-n1');
    expect(await count('[data-test="learns"]') === 1, 'a new bike does not say the app learns it as you fix it');
    expect(await count('.gcard.quiet') === 5, `not every system of a new bike is quiet (${await count('.gcard.quiet')})`);
    expect(await text('header') === 'Add brand, model and type', `a new bike's header line is "${await text('header')}"`);
    await click(page, 'tab-geometry');
    expect(await count('[data-test="geometry-used"]') === 0, 'a new bike says that the picture is drawn from its geometry');
    await click(page, 'tab-components');
    await shot('04-new-bike');
    await click(page, 'system-gears');
    await page.locator('[data-test="part-drive.chain_model"]').fill('Velmar R11');
    await page.locator('[data-test="part-drive.chain_model"]').press('Enter');
    await page.locator('[data-test="src-drive.chain_model"]').waitFor({ timeout: 3000 }).catch(() => undefined);
    expect(await text('src-drive.chain_model') === 'You set it here', `a typed part name's source is "${await text('src-drive.chain_model')}"`);
    await click(page, 'system-back');
    expect((await text('summary-gears')).includes('Velmar R11'), `the Gears row does not name the typed chain ("${await text('summary-gears')}")`);

    // Landscape: the preview on the left, the systems on the right.
    await click(page, 'header');
    expect(await count('[data-test="system-page-about"]') === 1, 'the header line does not open the bike\'s brand, model and type');
    await page.setViewportSize({ width: 844, height: 390 });
    await click(page, 'system-back');
    await page.locator('.wh button[aria-label="Back"]').click();
    await click(page, 'bike-s1');
    await shot('05-landscape');
    return { id, ending: 'ok', expected: 'ok', error: errors.length ? errors.join('; ') : undefined };
  } catch (e: any) {
    await shot_fail(page, dir);
    return { id, ending: 'crashed', expected: 'ok', error: crashed(e) };
  } finally {
    await ctx.close();
  }
}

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
  const due = bike('due', 'Corvana Strada SL 3', { pace: pace(600), spec: { model: 'corvana-strada-sl3', year: 2022 } });
  const soon = bike('soon', 'Brightwater City 8', { pace: pace(110), facts: { 'bike.colour': '#2e7d32' } });
  const none = bike('none', 'Lindholm E-Tour 5', { pace: pace(20), facts: { 'bike.colour': '#59616c', 'drive.gear_type': 'derailleur' } });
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
    const facts = await page.evaluate(() => document.querySelector('[data-test="bike-due"] .about')?.textContent?.match(/· (\d+) facts known$/)?.[1]);
    expect(Number(facts) > 5, `the bike added as a catalog model does not count its facts (${facts})`);
    await says('due', `600 km a month · ${facts} facts known`, 'Service due');
    await says('soon', '110 km a month · 1 fact known', 'Service soon');
    await says('none', '20 km a month · 2 facts known', 'Nothing due');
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
    expect(await page.getByRole('button', { name: /^Corvana Strada SL 3 600 km a month · \d+ facts known Service due$/ }).count() === 1, 'a row is not one button named by the bike, its line and its light');
    expect((await page.locator('[data-test="add-bike"]').textContent()) === 'Add another bike', 'the button below the bikes is not "Add another bike"');
    expect(!(await collisions()), `390 px: ${await collisions()}`);
    // The assistant button rests clear of the service lights and of "Add another bike".
    await standsStill(page, '[data-test="assistant"]');
    const under = await page.evaluate(() => {
      const a = document.querySelector('.assist')!.getBoundingClientRect();
      return [...document.querySelectorAll('.bikerow .light, [data-test="add-bike"]')].filter((e) => {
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
    await says('stop', '600 km a month · 2 facts known', 'Do not ride');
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

export const tests: E2eTest[] = [{ id: 'extras/garage', run: garage }, { id: 'extras/garage-list', run: garageList }];
