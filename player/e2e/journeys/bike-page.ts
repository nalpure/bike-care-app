// extras/bike-page: the bike page's main screen and its systems: it fits the phone, a ring opens a system, a fact is
// asked in a sheet with numbered dots on the bike, which zooms and turns, every way to close the sheet, Back at every level, rename and delete.
// extras/bike-add: adding what only some bikes have (battery and motor, suspension) and taking it away; where the fork's row is;
// the rings and the bottom bar with everything there is; a catalog bike that comes with both.
// extras/bike-geometry: one measure per page, turned by the finger, over the bike, the arrows, dots and keys; typing one, sliding one.
// extras/bike-text-only: the page without a picture.
import type { Browser, Page } from 'playwright';
import { URL, click, finger, inWebkit, onGarage, swipe, view, type E2eTest, type Result } from '../lib.js';

/** A catalog model (content/models.yaml) with a colour and one answer from a guide. */
const ROAD = {
  id: 's1', name: 'My road bike', added: '2026-05-01', findings: [], done: {}, serviceAsked: true, pace: [{ from: '2026-05-01', km: 100 }],
  facts: { 'bike.colour': '#c0392b', 'drive.barrel_adjuster': 'derailleur' },
  from: { 'drive.barrel_adjuster': { date: '2026-05-03', flow: 'adjust-rear-shifting' } },
  spec: { model: 'specialized-allez-elite', year: 2020, size: '56' },
};
const EBIKE = { id: 'e1', name: 'E-bike', added: '2026-05-01', findings: [], done: {}, facts: { 'bike.category': 'trekking_city', 'bike.ebike': true } };
/** A catalog bike without motor and suspension, one with both, and one stored before suspension was a system of its own. */
const SIRRUS = { id: 'p1', name: 'Sirrus', added: '2026-05-01', findings: [], done: {}, facts: { 'frame.fork_model': 'My carbon fork' }, spec: { model: 'specialized-sirrus-2', year: 2021 } };
const COMO = { id: 'c1', name: 'Como', added: '2026-05-01', findings: [], done: {}, facts: {}, spec: { model: 'specialized-turbo-como-3-igh', year: 2023 } };
const OLD = { id: 'o1', name: 'Old', added: '2026-05-01', findings: [], done: {}, facts: { 'bike.category': 'trekking_city', 'bike.ebike': true, 'frame.suspension': 'front', 'frame.fork_model': 'My fork' } };
const NEW = { id: 'n1', name: 'New bike', added: '2026-05-01', findings: [], done: {}, facts: {} };

const sheetGone = () => !document.querySelector('[data-test="sheet"]');
const focusOn = (test: string) => (document.activeElement as HTMLElement | null)?.dataset.test === test;
const viewIs = (v: string) => document.querySelector<HTMLElement>('#root')!.dataset.view === v;

/** The picture gives way and the assistant finds its place a frame or two after a new size or screen: waits until both rest. */
async function settled(page: Page): Promise<void> {
  await page.evaluate(() => { (window as any).__was = ''; });
  await page.waitForFunction(() => {
    const w = window as any;
    const now = [document.querySelector('.bk-stage')!.clientHeight, document.querySelector('.assist')!.getBoundingClientRect().top].join();
    w.__n = w.__was === now ? (w.__n ?? 0) + 1 : 0;
    w.__was = now;
    return w.__n > 8;
  }, undefined, { polling: 'raf' });
}

/** What of the main screen is cut off, covers something, or is too small to touch. */
const layout = (page: Page) => page.evaluate(() => {
  const bad: string[] = [];
  const panel = document.querySelector('.bk-panel')!;
  if (panel.scrollHeight > panel.clientHeight) bad.push(`it scrolls (${panel.scrollHeight} of ${panel.clientHeight} px)`);
  const assist = document.querySelector('.assist')!.getBoundingClientRect();
  for (const e of document.querySelectorAll<HTMLElement>('.bikepage button')) {
    const r = e.getBoundingClientRect();
    if (!r.width || e.hidden) continue;
    const name = e.dataset.test ?? e.textContent;
    if (r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight) bad.push(`${name} leaves the screen`);
    if (r.width < 44 || r.height < 43.5) bad.push(`${name} is ${Math.round(r.width)} x ${Math.round(r.height)} px`);
    if (assist.left < r.right && r.left < assist.right && assist.top < r.bottom && r.top < assist.bottom) bad.push(`the assistant covers ${name}`);
  }
  const pic = document.querySelector('.bk-stage')!.clientHeight;
  if (pic < 90) bad.push(`the picture is ${pic} px high`);
  return bad.join(', ');
});

const bikePage = (browser: Browser): Promise<Result> => onGarage(browser, 'extras/bike-page', [ROAD, EBIKE, NEW], async ({ page, expect, shot, text, stored, until }) => {
  // (the last ring is "Add")
  for (const [bike, rings] of [['s1', 6], ['e1', 7]] as const) {
    await click(page, `bike-${bike}`);
    expect(await view(page) === `bike:${bike}`, `the bike page is called "${await view(page)}"`);
    expect(await page.locator('[data-test="rings"] .ring').count() === rings, `${bike} does not show ${rings} rings`);
    for (const [width, height] of [[390, 780], [390, 664], [320, 568]]) {
      await page.setViewportSize({ width, height });
      await settled(page);
      const bad = await layout(page);
      expect(!bad, `${bike} at ${width} x ${height}: ${bad}`);
      await shot(`01-main-${bike}-${width}x${height}`);
      const hint = await page.evaluate(() => {
        const e = document.querySelector<HTMLElement>('[data-test="turn-hint"]');
        const r = e?.getBoundingClientRect();
        if (!e || !r!.width) return 'missing';
        const pic = document.querySelector('.bk-stage')!.getBoundingClientRect();
        const a = document.querySelector('.assist')!.getBoundingClientRect();
        if (r!.left < pic.left || r!.right > pic.right || r!.top < pic.top + 46 || r!.bottom > pic.bottom) return 'outside the picture';
        return r!.right > a.left && a.right > r!.left && r!.bottom > a.top && a.bottom > r!.top ? 'under the assistant' : '';
      });
      expect(!hint, `the hint that the bike turns is ${hint} (${bike} at ${width} x ${height})`);
    }
    await page.setViewportSize({ width: 390, height: 780 });
    await click(page, 'bike-back');
  }

  await click(page, 'bike-s1');
  expect(/^\d\d facts known$/.test(await text('facts-known')), `the line under the name says "${await text('facts-known')}"`);
  expect(await page.locator('[data-test="bike-head"] button').count() === 0, 'there is a button under the name');
  expect(await page.locator('.tabbar').count() === 0 && await page.locator('canvas').count() === 1, 'the page has a tab bar, or not one 3D view');
  expect(/^Gears, \d of 4 known$/.test(await page.locator('[data-test="ring-gears"]').getAttribute('aria-label') ?? ''), 'the ring of the gears does not say how much is known');

  // Told once: the hint stays until the bike is first turned, on every bike and after a new start of the app.
  const hintGone = () => !document.querySelector<HTMLElement>('[data-test="turn-hint"]')?.offsetWidth;
  await page.locator('[data-test="preview"] canvas').dispatchEvent('click');
  expect(!(await page.evaluate(hintGone)), 'the hint goes away before the bike was turned');
  const main = (await page.locator('[data-test="preview"]').boundingBox())!;
  await page.mouse.move(main.x + 100, main.y + 100);
  await page.mouse.down();
  await page.mouse.move(main.x + 160, main.y + 100, { steps: 4 });
  await page.mouse.up();
  expect(await until(hintGone), 'the hint stays after the bike was turned');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('bike-app/v2')!).turned === true), 'it is not kept that the user can turn the bike');
  await click(page, 'bike-back');
  await click(page, 'bike-s1');
  expect(await page.evaluate(hintGone), 'the hint is back after it was followed');

  // A system: calm list, the answer in a sheet, closed in every way there is.
  await click(page, 'ring-gears');
  expect(await view(page) === 'bike:s1:gears', `the ring opened "${await view(page)}"`);
  expect(await page.locator('[data-test="dock"] [aria-pressed="true"]').getAttribute('data-test') === 'ring-gears', 'the dock does not mark the open system');
  const row = 'row-drive.rear_speeds';
  const ways: Array<[string, () => Promise<unknown>]> = [
    ['Escape', () => page.keyboard.press('Escape')],
    ['its X', () => click(page, 'sheet-close')],
    ['Back', () => click(page, 'bike-back')],
    ['the browser\'s Back', () => page.goBack()],
    ['a tap on the bike', () => page.locator('[data-test="preview"]').click({ position: { x: 40, y: 90 } })],
    ['pulling it down', async () => {
      const b = (await page.locator('[data-test="sheet-head"]').boundingBox())!;
      await swipe(page, [b.x + 80, b.y + 20], [b.x + 84, b.y + 190]);
    }],
  ];
  for (const [name, close] of ways) {
    await click(page, row);
    expect(await until(() => document.querySelector('[data-test="sheet"]')?.contains(document.activeElement)), 'the focus does not go into the sheet');
    expect(await page.evaluate(() => (document.querySelector('.bk-panel') as HTMLElement).inert), 'the list behind the sheet can be used');
    await close();
    expect(await until(sheetGone), `${name} does not close the sheet`);
    expect(await view(page) === 'bike:s1:gears', `${name} closed more than the sheet (${await view(page)})`);
    expect(await until(focusOn, row), `after ${name} the focus is not back on the row`);
  }
  await click(page, row);
  await click(page, 'fact-drive.rear_speeds-12');
  expect((await text(row)).endsWith('12') && (await stored('s1')).facts['drive.rear_speeds'] === 12, `a tapped number is not kept (${await text(row)})`);
  await click(page, row);
  expect(await text('sheet-source') !== '', 'the sheet does not say where the value came from');
  await click(page, 'fact-clear');
  expect((await stored('s1')).facts['drive.rear_speeds'] === undefined, 'Clear does not take the told value away');

  // Barrel adjuster: the numbers of the answers are the numbers on the bike; a dot answers.
  await click(page, 'row-drive.barrel_adjuster');
  expect(await until(() => document.querySelectorAll('.spot').length === 3), 'the bike does not show three numbered dots');
  const numbers = await page.evaluate(() => ({
    dots: [...document.querySelectorAll<HTMLElement>('.spot')].map((e) => `${e.dataset.spot}:${e.textContent}`).join(),
    answers: [...document.querySelectorAll<HTMLElement>('[data-test="answers"] button')].map((e) => `${e.dataset.test!.split('-').at(-1)}:${e.querySelector('.bk-nr')?.textContent}`).join(),
  }));
  expect(numbers.dots === numbers.answers, `dots ${numbers.dots}, answers ${numbers.answers}`);
  await shot('02-barrel');

  // The wheel zooms and a drag turns the bike, and it stays so: the dots sit on the bike, so they tell where it is.
  const dots = () => page.evaluate(() => [...document.querySelectorAll('.spot')].map((e) => {
    const r = e.getBoundingClientRect();
    return [r.x, r.y];
  }));
  const wide = (d: number[][]) => Math.max(...d.map(([x]) => x)) - Math.min(...d.map(([x]) => x));
  const widthIs = (o: { over?: number; under?: number }) => {
    const xs = [...document.querySelectorAll('.spot')].map((e) => e.getBoundingClientRect().x);
    const w = Math.max(...xs) - Math.min(...xs);
    return w > (o.over ?? 0) && w < (o.under ?? Infinity);
  };
  const bike = (await page.locator('[data-test="preview"]').boundingBox())!;
  const [mx, my] = [bike.x + bike.width / 2, bike.y + 90];
  const near = wide(await dots());
  await page.locator('[data-test="preview"] canvas').dispatchEvent('wheel', { deltaY: -400, clientX: mx, clientY: my, bubbles: true, cancelable: true });
  expect(await until(widthIs, { over: near * 1.4 }), 'the wheel over the bike does not zoom in');
  await page.locator('[data-test="preview"] canvas').dispatchEvent('wheel', { deltaY: 4000, clientX: mx, clientY: my, bubbles: true, cancelable: true });
  expect(await until(widthIs, { under: near * 1.1 }), 'the wheel over the bike does not zoom out again');
  await page.mouse.move(mx, my);
  await page.mouse.down();
  await page.mouse.move(mx + 190, my, { steps: 8 });
  // the finger stops before it lifts, so the bike does not turn on
  await page.waitForTimeout(80);
  await page.mouse.move(mx + 191, my);
  await page.mouse.up();
  expect(await until(widthIs, { under: near * 0.6 }), 'a drag does not turn the bike to its end');
  // fixed: nothing may turn it back within this time
  await page.waitForTimeout(3000);
  expect(wide(await dots()) < near * 0.6, 'the bike does not stay where the finger left it');
  expect(!(await page.evaluate(sheetGone)), 'turning the bike closes the question');
  await page.locator('.spot[data-spot="inline"]').click({ force: true });
  expect(await until(sheetGone) && (await stored('s1')).facts['drive.barrel_adjuster'] === 'inline', 'a tap on a dot does not answer');
  expect(await until(() => !document.querySelector('.spot')), 'the dots stay after the answer');

  // A part's name typed and another system tapped at once: the name is kept and the tap counts.
  await click(page, 'parts-open');
  await page.locator('[data-test="part-drive.chain_model"]').fill('A new chain');
  await click(page, 'ring-frame');
  expect(await until(viewIs, 'bike:s1:frame'), 'the tap after typing a part\'s name was lost');
  expect((await stored('s1')).facts['drive.chain_model'] === 'A new chain', 'the typed part name was not kept');
  await page.locator('[data-test="colour"]').fill('#2e7d32');
  await page.locator('[data-test="colour"]').blur();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('bike-app/v2')!).bikes[0].facts['bike.colour'] === '#2e7d32', undefined, { timeout: 3000 }).catch(() => expect(false, 'the picked colour is not kept'));
  await click(page, 'row-bike.year');
  await page.locator('[data-test="fact-bike.year"]').fill('20');
  await click(page, 'fact-save');
  expect(!!(await text('fact-error')), 'an impossible number is taken');
  await page.locator('[data-test="fact-bike.year"]').fill('2020');
  await page.keyboard.press('Enter');
  expect(await until(sheetGone), 'Enter in the field does not close the sheet');
  expect((await text('row-bike.year')).includes('2020'), `the model year says "${await text('row-bike.year')}"`);
  const rows = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.bk-panel [data-test^="row-"]')].map((e) => e.dataset.test).join());
  expect(rows === 'row-bike.brand,row-bike.model,row-bike.year,row-geometry,row-bike.colour,row-frame.fork_model', `Frame lists ${rows}`);
  await click(page, 'row-frame.fork_model');
  await page.locator('[data-test="fact-frame.fork_model"]').fill('A steel fork');
  await click(page, 'fact-save');
  expect((await text('row-frame.fork_model')).includes('A steel fork'), 'the typed fork does not show');
  await shot('05-frame');
  await click(page, 'ring-wheels');
  expect(await page.locator('[data-test="row-geometry.wheel_bsd_mm"]').count() === 1, 'Wheels does not show the wheel size');
  await shot('03-wheels');

  // Back at every level, and the open ring leads home.
  await click(page, 'ring-wheels');
  expect(await view(page) === 'bike:s1', 'a tap on the open ring does not lead to the main screen');
  await click(page, 'ring-frame');
  await page.goBack();
  expect(await until(viewIs, 'bike:s1'), 'the browser\'s Back does not lead from a system to the main screen');

  await click(page, 'bike-menu');
  await click(page, 'bike-rename');
  expect(await until(focusOn, 'bike-name'), 'Rename does not open the name');
  await page.locator('[data-test="bike-name"]').fill('Specialized Allez Elite');
  await page.keyboard.press('Enter');
  expect(await until(() => document.querySelector('[data-test="bike-head"] h1')?.textContent === 'Specialized Allez Elite'), 'the new name does not show');
  await click(page, 'bike-menu');
  await click(page, 'remove-bike');
  await click(page, 'confirm-cancel');
  expect(await view(page) === 'bike:s1' && !!(await stored('s1')), 'Cancel does not keep the bike');

  await page.setViewportSize({ width: 844, height: 390 });
  expect(await until(() => (() => { const a = document.querySelector('.bk-stage')!.getBoundingClientRect(), b = document.querySelector('.bk-panel')!.getBoundingClientRect(); return a.right <= b.left + 1 && a.height > 380; })()), 'on its side the picture is not on the left');
  await shot('04-landscape');
  await click(page, 'bike-back');
  expect(await view(page) === 'garage', 'Back does not lead to the garage');
});

const geometry = (browser: Browser): Promise<Result> => onGarage(browser, 'extras/bike-geometry', [ROAD, NEW], async ({ page, expect, shot, text, stored, until }) => {
  const at = () => page.evaluate(() => [...document.querySelectorAll('.pips button')].findIndex((e) => e.getAttribute('aria-pressed') === 'true'));
  const comes = async (n: number, how: string) => {
    const ok = await until((n) => document.querySelectorAll('.pips button')[n].getAttribute('aria-pressed') === 'true', n);
    expect(ok, `${how} leads to measure ${(await at()) + 1}, not ${n + 1}`);
  };
  await click(page, 'bike-s1');
  await click(page, 'ring-frame');
  expect((await text('row-geometry')).endsWith('All known'), `the row of a complete geometry says "${await text('row-geometry')}"`);
  await click(page, 'row-geometry');
  expect(await view(page) === 'bike:s1:geometry', `the row opens "${await view(page)}"`);
  expect(await page.locator('[data-test="dock"] [aria-pressed="true"]').getAttribute('data-test') === 'ring-frame', 'the dock does not mark Frame, where Geometry belongs');
  expect(await page.locator('.pg').count() === 10 && await page.locator('[data-test="measure-geometry.wheel_bsd_mm"]').count() === 0, 'Geometry does not have its ten measures');
  await settled(page);
  const covers = await page.evaluate(() => {
    const a = document.querySelector('.assist')!.getBoundingClientRect();
    const scale = document.querySelector('.pg .scale')!.getBoundingClientRect();
    return a.left < scale.right && a.right > scale.left && a.top < scale.bottom && a.bottom > scale.top;
  });
  expect(!covers, 'the assistant covers the scale of a measure');
  expect(await text('geometry-note') === '', `a complete table says "${await text('geometry-note')}"`);
  await shot('01-reach');

  // A finger on the text. WebKit cannot be swiped sideways by a test (see `finger`); its own scrolling is played there.
  const strip = (await page.locator('.pages').boundingBox())!;
  if (inWebkit(page)) await page.locator('.pages').evaluate((e) => e.scrollTo({ left: e.clientWidth, behavior: 'instant' }));
  else {
    const { touch, done } = await finger(page);
    const y = strip.y + 60;
    await touch('touchStart', [320, y]);
    for (let x = 300; x >= 90; x -= 15) await touch('touchMove', [x, y]);
    // the finger stops before it lifts, or Chromium flings on
    await page.waitForTimeout(80);
    await touch('touchMove', [90, y]);
    await touch('touchEnd');
    await done();
  }
  await comes(1, 'a swipe on the text');
  // over the bike, with the mouse: pointer events in both browsers
  const pic = (await page.locator('[data-test="preview"]').boundingBox())!;
  await page.mouse.move(pic.x + 300, pic.y + 150);
  await page.mouse.down();
  await page.mouse.move(pic.x + 120, pic.y + 150, { steps: 6 });
  await page.mouse.up();
  await comes(2, 'a swipe over the bike');
  await click(page, 'measure-next');
  await comes(3, 'the arrow');
  await page.locator('.pages').focus();
  await page.keyboard.press('ArrowLeft');
  await comes(2, 'the arrow key');
  expect(await until(() => document.querySelector('.mlabel')?.textContent.includes(document.querySelectorAll('.pg .num')[2].textContent!)), 'the bike does not wear the number of the open measure');

  // Typing: any number is kept, one no bike has with a warning; Escape keeps the old one.
  await click(page, 'dot-geometry.reach_mm');
  await comes(0, 'a dot');
  const open = () => click(page, 'value-geometry.reach_mm');
  const type = page.locator('[data-test="type-geometry.reach_mm"]');
  const old = await text('value-geometry.reach_mm');
  await open();
  await type.fill('5');
  await page.keyboard.press('Escape');
  expect(await text('value-geometry.reach_mm') === old, 'Escape does not keep the old number');
  await open();
  await type.fill('5');
  await page.keyboard.press('Enter');
  expect(await text('value-geometry.reach_mm') === '5 mm' && (await stored('s1')).facts['geometry.reach_mm'] === 5, 'a reach no bike has is not kept');
  expect(/^Reach is outside what bikes have.*closest bike\.$/.test(await text('geometry-note')), `a reach of 5 mm says "${await text('geometry-note')}"`);
  await settled(page);
  await shot('06-outside');
  await open();
  await type.fill('386');
  await page.keyboard.press('Enter');
  expect(await text('value-geometry.reach_mm') === '386 mm' && (await stored('s1')).facts['geometry.reach_mm'] === 386, 'a typed reach is not kept');
  expect(await text('geometry-note') === '', 'the warning stays after the number is put right');
  expect(await at() === 0, 'typing turned the page');

  // Sliding: the knob follows the finger, the number and the bike with it; it is kept when the finger lifts.
  const slider = page.locator('[data-test="slide-geometry.reach_mm"]');
  expect(await slider.count() === 1, 'a measure has no slider');
  if (await slider.count()) {
    const knob = async () => {
      const b = (await page.locator('[data-test="measure-geometry.reach_mm"] .scale i').boundingBox())!;
      return [b.x + b.width / 2, b.y + b.height / 2] as const;
    };
    const reach = async () => (await stored('s1')).facts['geometry.reach_mm'];
    const [x, y] = await knob();
    // a line sketch stands in for the bike while the finger is down: the bike itself is built once, when it lifts
    const drawn = () => page.evaluate(() => {
      const e = document.querySelector<SVGElement>('.sketch');
      const w = window as any;
      const same = w.__model === w.__app.stage.v.model;
      w.__model = w.__app.stage.v.model;
      return { same, path: e?.querySelector('path')?.getAttribute('d') ?? '' };
    });
    const sketched = (on: boolean) => until((on) => {
      const e = document.querySelector<SVGElement>('.sketch');
      return !!e && (getComputedStyle(e).visibility === 'visible') === on;
    }, on);
    await drawn();
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 10, y, { steps: 3 });
    expect(await sketched(true), 'no sketch while the knob is pulled');
    const first = await drawn();
    await page.mouse.move(x + 20, y, { steps: 3 });
    expect(await until((was) => document.querySelector('.sketch path')?.getAttribute('d') !== was, first.path), 'the sketch does not follow the knob');
    expect(first.same && (await drawn()).same, 'the bike is built anew while the knob is pulled');
    await shot('07-sliding');
    const shown = await text('value-geometry.reach_mm');
    expect(parseInt(shown) > 386, `the number does not follow the knob (${shown})`);
    expect(await until((t) => document.querySelector('.mlabel')?.textContent === t, shown), 'the bike does not wear the number under the finger');
    expect(await reach() === 386, 'a number is kept before the finger lifts');
    expect(Math.abs((await knob())[0] - x - 20) < 4, 'the knob is not under the finger');
    await page.mouse.up();
    expect(await sketched(false), 'the sketch stays after the finger lifts');
    expect(!(await drawn()).same, 'the bike does not take the new shape when the finger lifts');
    expect(await reach() === parseInt(shown), `letting go at ${shown} keeps ${await reach()}`);
    await slider.focus();
    await page.keyboard.press('ArrowRight');
    expect(await reach() === parseInt(shown) + 1, 'an arrow key does not move the knob by one');
    expect(await at() === 0, 'sliding turned the page');
    await shot('03-slid');
    // beside the knob the bar is no control: a swipe that starts there must not change the number
    const [kx, ky] = await knob();
    await page.mouse.click(kx + 100, ky);
    expect(await reach() === parseInt(shown) + 1, 'a tap beside the knob changes the number');
    // The camera holds still and the reach lifts no wheel, so the sketch's lowest point, the wheels', stays where it is (px).
    // At several widths: whether a rounded radius shifts a wheel depends on its size on the screen.
    for (const width of [388, 384, 380, 376]) {
      await page.setViewportSize({ width, height: 780 });
      await settled(page);
      const [fx, fy] = await knob();
      await page.mouse.move(fx, fy);
      await page.mouse.down();
      await page.mouse.move(fx + 4, fy); // (1 px can be less than one step of the slider)
      expect(await sketched(true), `${width} px wide: no sketch while the knob is pulled`);
      const low: number[] = [];
      for (let i = 5; i <= 16; i++) {
        await page.mouse.move(fx + i, fy);
        low.push(await page.evaluate(() => new Promise<number>((done) => requestAnimationFrame(() => requestAnimationFrame(() => {
          const b = document.querySelector<SVGSVGElement>('.sketch')!.getBBox();
          done(b.y + b.height);
        })))));
      }
      await page.mouse.up();
      expect(await sketched(false), `${width} px wide: the sketch stays after the finger lifts`);
      const jump = Math.max(...low) - Math.min(...low);
      expect(jump < 0.3, `${width} px wide: the sketch's wheels jump by ${jump.toFixed(1)} px while the knob is pulled`);
    }
    await page.setViewportSize({ width: 390, height: 780 });
    await settled(page);
  }

  await page.goBack();
  expect(await until(viewIs, 'bike:s1:frame'), 'the browser\'s Back does not lead from Geometry to Frame');
  await click(page, 'row-geometry');
  await click(page, 'ring-frame');
  expect(await view(page) === 'bike:s1:frame', 'the ring of Frame does not lead from Geometry to Frame');
  await click(page, 'bike-back');
  await click(page, 'bike-back');
  await click(page, 'bike-n1');
  await click(page, 'ring-frame');
  expect((await text('row-geometry')).endsWith('0 of 10 known'), `the row of an empty geometry says "${await text('row-geometry')}"`);
  await click(page, 'row-geometry');
  expect(await text('value-geometry.reach_mm') === 'Add', 'an unknown measure does not say "Add"');
  expect(/estimates the measures you have not added/.test(await text('geometry-note')), `a new bike's Geometry says "${await text('geometry-note')}"`);
  expect(await page.locator('[data-test="slide-geometry.reach_mm"]').getAttribute('aria-valuetext') === 'Not known', 'the slider of an unknown measure claims a number');
  await shot('02-new-bike');

  // A blank measure's knob is grey and stands where the bike is drawn; pulled, it is the bike's own number, and only that one.
  await click(page, 'dot-geometry.head_angle_deg');
  await comes(5, 'a dot');
  await settled(page);
  const blank = page.locator('[data-test="measure-geometry.head_angle_deg"] .scale i');
  const grey = () => blank.evaluate((e) => e.classList.contains('none'));
  const left = () => blank.evaluate((e) => parseFloat((e as HTMLElement).style.left));
  expect(await grey(), 'the knob of a blank measure is not grey');
  // the standard city bike's 70.5 degrees, on a scale from 62 to 76
  expect(Math.abs(await left() - 60.7) < 0.5, `the knob of a blank measure is at ${await left()} %, not where the bike is drawn`);
  const box = (await blank.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 - 60, box.y + box.height / 2, { steps: 6 });
  expect(!await grey(), 'the knob stays grey under the finger');
  await page.mouse.up();
  const facts = (await stored('n1')).facts;
  expect(Object.keys(facts).filter((k) => k.startsWith('geometry.')).join() === 'geometry.head_angle_deg', `pulling one knob stores ${Object.keys(facts)}`);
  expect(!await grey(), 'a number that was added has a grey knob');
  expect(await text('value-geometry.wheelbase_mm') === 'Add', 'another measure claims a number');
  const wheelbase = await page.locator('[data-test="measure-geometry.wheelbase_mm"] .scale i').evaluate((e) => parseFloat((e as HTMLElement).style.left));
  // 1090 mm on a scale from 900 to 1400 is 38 %
  expect(wheelbase > 39, `the wheelbase's grey knob does not follow the bike (${wheelbase} %)`);
  await shot('04-one-number');

  // Numbers no bike can have together: they are kept, and the page asks to check them.
  for (const [i, key, n] of [[0, 'reach_mm', 330], [7, 'chainstay_mm', 390], [4, 'wheelbase_mm', 1400]] as const) {
    await click(page, `dot-geometry.${key}`);
    await comes(i, 'a dot');
    await settled(page);
    await click(page, `value-geometry.${key}`);
    await page.locator(`[data-test="type-geometry.${key}"]`).fill(String(n));
    await page.keyboard.press('Enter');
  }
  expect(/^These numbers do not fit together/.test(await text('geometry-note')), `impossible numbers say "${await text('geometry-note')}"`);
  expect(await text('value-geometry.wheelbase_mm') === '1400 mm', 'the number that was typed is not kept');
  await settled(page);
  await shot('05-contradiction');
});

const textOnly = (browser: Browser): Promise<Result> => onGarage(browser, 'extras/bike-text-only', [ROAD], async ({ page, expect, shot, text }) => {
  await click(page, 'bike-s1');
  expect(await page.locator('.bikepage canvas').count() === 0, 'text-only mode shows a picture');
  await click(page, 'ring-gears');
  await click(page, 'row-drive.barrel_adjuster');
  expect(await page.locator('.bk-nr').count() === 0, 'the answers have numbers without a bike to find them on');
  await click(page, 'fact-drive.barrel_adjuster-shifter');
  await click(page, 'ring-frame');
  await click(page, 'row-geometry');
  await click(page, 'measure-next');
  expect(await page.waitForFunction(() => document.querySelectorAll('.pips button')[1].getAttribute('aria-pressed') === 'true', undefined, { timeout: 3000 }).then(() => true, () => false), 'the measures cannot be turned');
  expect(await text('geometry-note') === '', 'it speaks of a picture that is not there');
  await shot('01-geometry');
  await click(page, 'bike-back');
  await click(page, 'bike-back');
  await click(page, 'ring-add');
  expect(await page.locator('[data-test="sheet-add"] img').count() === 0 && await page.locator('[data-test="add-suspension"] svg').count() > 0, 'without pictures the sheet does not show the system\'s icon');
}, { textOnly: true });

/** What of the bottom bar cannot be read: a name that leaves the screen or touches the next one, a ring too small to touch. */
const dockProblems = (page: Page) => page.evaluate(() => {
  const bad: string[] = [];
  const rings = [...document.querySelectorAll<HTMLElement>('[data-test="dock"] .ring')];
  const names = rings.map((e) => {
    const range = document.createRange();
    range.selectNodeContents(e.querySelector('span')!);
    return { name: e.textContent!, r: range.getBoundingClientRect() };
  });
  names.forEach(({ name, r }, i) => {
    if (r.left < 0 || r.right > innerWidth) bad.push(`${name} leaves the screen`);
    if (i && r.left - names[i - 1].r.right < 2) bad.push(`${name} touches ${names[i - 1].name}`);
    const box = rings[i].getBoundingClientRect();
    if (box.width < 43.5 || box.height < 43.5) bad.push(`${name} is ${Math.round(box.width)} x ${Math.round(box.height)} px`);
  });
  return bad.join(', ');
});

const add = (browser: Browser): Promise<Result> => onGarage(browser, 'extras/bike-add', [SIRRUS, COMO, OLD], async ({ page, expect, shot, text, stored, until }) => {
  const ids = (box: string) => page.evaluate((box) => [...document.querySelectorAll<HTMLElement>(`[data-test="${box}"] .ring`)].map((e) => e.dataset.test!.slice(5)).join(), box);
  await click(page, 'bike-p1');
  expect(await ids('rings') === 'frame,cockpit,gears,brakes,wheels,add', `a plain bike shows ${await ids('rings')}`);

  // The sheet offers what the bike lacks. Suspension asks where: nothing is stored before the answer.
  await click(page, 'ring-add');
  const head = await page.locator('#sheet-title').textContent();
  expect(head === 'What else does it have?', `the sheet is headed "${head}"`);
  expect((await text('add-esystem')).startsWith('Battery and motor') && (await text('add-suspension')).startsWith('Suspension'), 'the sheet does not offer the battery and the suspension');
  expect(await until(() => [...document.querySelectorAll<HTMLImageElement>('[data-test="sheet-add"] img')].filter((i) => i.complete && i.naturalWidth > 0).length === 2), 'the sheet does not show two pictures');
  await shot('01-sheet');
  await click(page, 'sheet-close');
  expect(await until(sheetGone) && await until(focusOn, 'ring-add'), 'the closed sheet does not give the focus back to Add');
  await click(page, 'ring-add');
  await click(page, 'add-suspension');
  const where = await page.evaluate(() => [...document.querySelectorAll('[data-test="answers"] button')].map((e) => e.textContent).join());
  expect(where === 'Suspension fork,Front and rear', `the sheet asks where with ${where}`);
  expect((await stored('p1')).facts['frame.suspension'] === undefined, 'suspension is stored before it is said where');
  await shot('02-where');
  await page.goBack();
  expect(await until(() => !!document.querySelector('[data-test="sheet-add"]')), 'Back does not lead from the question to what can be added');
  await page.goBack();
  expect(await until(sheetGone) && await view(page) === 'bike:p1', 'Back does not close the sheet');
  await click(page, 'ring-add');
  await click(page, 'add-suspension');
  await click(page, 'fact-frame.suspension-front');
  expect(await until(sheetGone) && (await stored('p1')).facts['frame.suspension'] === 'front', 'the answer does not add the suspension');
  expect(await ids('rings') === 'frame,cockpit,gears,brakes,wheels,suspension,add', `after adding suspension: ${await ids('rings')}`);
  const marked = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.ring.new')].map((e) => e.dataset.test).join());
  expect(await marked() === 'ring-suspension', `marked as new: ${await marked()}`);
  expect(await until(focusOn, 'ring-suspension'), 'the focus does not go to the new ring');
  expect(await page.evaluate(() => (window as any).__app.stage.v.model.spec.forkKind) === 'susp', 'the bike in the picture does not get the fork');
  await shot('03-added');

  // The fork is in one place at a time, with the name it had.
  await click(page, 'ring-suspension');
  expect(await until(() => document.querySelector('[data-test="row-frame.fork_model"]')?.textContent?.includes('My carbon fork')), 'Suspension does not show the fork with its name');
  expect((await text('row-frame.suspension')).includes('Suspension fork') && await page.locator('[data-test="row-frame.shock_model"]').count() === 0, 'a bike with a suspension fork asks for a rear shock');
  expect(await ids('dock') === 'frame,cockpit,gears,brakes,wheels,suspension', `the bottom bar shows ${await ids('dock')}`);
  await settled(page);
  await shot('04-suspension');
  await click(page, 'row-frame.suspension');
  await click(page, 'fact-frame.suspension-full');
  expect(await page.locator('[data-test="row-frame.shock_model"]').count() === 1, 'full suspension does not ask for the rear shock');
  await click(page, 'ring-frame');
  expect(await page.locator('[data-test="row-frame.fork_model"]').count() === 0, 'the fork is in Frame and in Suspension');

  // Battery and motor: one tap. Then nothing is left to add, and every ring and name has room.
  await click(page, 'bike-back');
  expect(await marked() === '', 'the new ring stays marked after it was opened');
  await click(page, 'ring-add');
  expect(await page.locator('[data-test="add-suspension"]').count() === 0, 'the sheet offers what the bike has');
  await click(page, 'add-esystem');
  expect(await until(sheetGone) && (await stored('p1')).facts['bike.ebike'] === true, 'battery and motor are not added with one tap');
  expect(await ids('rings') === 'frame,cockpit,gears,brakes,wheels,esystem,suspension', `with everything: ${await ids('rings')}`);
  for (const [width, height] of [[390, 780], [390, 664], [320, 568]]) {
    await page.setViewportSize({ width, height });
    await settled(page);
    const bad = await layout(page);
    expect(!bad, `everything at ${width} x ${height}: ${bad}`);
    await shot(`05-all-${width}x${height}`);
    await click(page, 'ring-esystem');
    await settled(page);
    const names = await dockProblems(page);
    expect(!names, `the bottom bar at ${width} px: ${names}`);
    await shot(`06-esystem-${width}x${height}`);
    await click(page, 'bike-back');
  }
  await page.setViewportSize({ width: 390, height: 780 });

  // Taking away asks first; then back on the main screen, the typed name is kept.
  await click(page, 'ring-suspension');
  await click(page, 'remove-suspension');
  const asks = page.locator('[role="alertdialog"]');
  const asked = await asks.count() === 1;
  expect(asked, 'Remove takes the suspension away without asking');
  if (!asked) return;
  expect(await asks.getAttribute('aria-label') === 'Remove suspension?', `it asks "${await asks.getAttribute('aria-label')}"`);
  await shot('07-remove');
  await click(page, 'confirm-cancel');
  expect(await view(page) === 'bike:p1:suspension' && (await stored('p1')).facts['frame.suspension'] !== 'rigid', 'Cancel does not keep the suspension');
  await click(page, 'remove-suspension');
  await click(page, 'confirm-ok');
  expect(await until(viewIs, 'bike:p1') && (await stored('p1')).facts['frame.suspension'] === 'rigid', 'Remove does not take the suspension away');
  expect(await ids('rings') === 'frame,cockpit,gears,brakes,wheels,esystem,add', `after removing: ${await ids('rings')}`);
  await click(page, 'ring-frame');
  expect((await text('row-frame.fork_model')).includes('My carbon fork'), 'the name of the fork is lost');
  await click(page, 'bike-back');
  await click(page, 'bike-back');

  // Bikes that come with both, from the catalog or stored before: no Add; what the catalog says can be taken away too.
  for (const id of ['c1', 'o1']) {
    await click(page, `bike-${id}`);
    expect(await ids('rings') === 'frame,cockpit,gears,brakes,wheels,esystem,suspension', `${id} shows ${await ids('rings')}`);
    await click(page, 'ring-esystem');
    await click(page, 'remove-esystem');
    await click(page, 'confirm-ok');
    expect(await until(viewIs, `bike:${id}`) && (await stored(id)).facts['bike.ebike'] === false, `${id}: Remove does not take the motor away`);
    expect(await ids('rings') === 'frame,cockpit,gears,brakes,wheels,suspension,add', `${id} without its motor: ${await ids('rings')}`);
    await click(page, 'bike-back');
  }

  // Without WebGL the sheet shows the systems' icons.
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
    // three.js reports the missing WebGL; here it is meant
    const { error } = console;
    console.error = (...a) => String(a[0]).includes('Error creating WebGL context') || error(...a);
  });
  await page.goto('about:blank');
  await page.goto(URL);
  await page.waitForFunction(() => !!(window as any).__app);
  await page.locator('.tabbar button[data-tab="garage"]').click();
  await click(page, 'bike-p1');
  await click(page, 'ring-add');
  expect(await page.locator('[data-test="sheet-add"] img').count() === 0 && await page.locator('[data-test="add-suspension"] svg').count() > 0, 'without WebGL the sheet does not show the icon');
});

export const tests: E2eTest[] = [{ id: 'extras/bike-page', run: bikePage }, { id: 'extras/bike-add', run: add }, { id: 'extras/bike-geometry', run: geometry }, { id: 'extras/bike-text-only', run: textOnly }];
