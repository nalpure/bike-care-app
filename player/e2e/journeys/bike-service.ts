// extras/bike-service: the clocks: "Done today" and its undo, leaving to a guide and back, the history, what a check
// found; the first questions (new, a day, not sure). extras/bike-riding: the km graph by tap, swipe, keys and typing.
import type { Browser } from 'playwright';
import { click, onGarage, view, type E2eTest, type Result } from '../lib.js';

const viewIs = (v: string) => document.querySelector<HTMLElement>('#root')!.dataset.view === v;

/** The user's day, `n` days ago. */
const ago = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((x) => String(x).padStart(2, '0')).join('-');
};
const pace = [{ from: ago(200), km: 300 }];
const base = { added: ago(200), findings: [], facts: { 'drive.gear_type': 'derailleur' } };
const USED = { ...base, id: 'a', name: 'In use', pace, done: { 'chain-care': [ago(60), ago(40)], 'adjust-rear-shifting': [ago(40)] } };
const BENT = {
  ...base, id: 'b', name: 'Bent', pace, done: { 'chain-care': [ago(2)], 'adjust-rear-shifting': [ago(2)] },
  findings: [{ inspection: 'derailleur-alignment', state: 'crooked', source: 'routine-check', job: 'derailleur-check-at-shop', urgency: 'do_not_ride', date: ago(1) }],
};
const fresh = (id: string) => ({ ...base, id, name: `Bike ${id}`, done: {} });

const service = (browser: Browser): Promise<Result> => onGarage(browser, 'extras/bike-service', [USED, BENT, fresh('new'), fresh('used')], async ({ page, expect, shot, text, stored, until }) => {
  const rows = () => page.locator('.clock').evaluateAll((all) => all.map((e) => (e as HTMLElement).dataset.test!.slice(6)));
  const open = async (bike: string) => {
    await click(page, `bike-${bike}`);
    await click(page, 'service-line');
  };
  const home = async () => {
    while (await view(page) !== 'garage') await click(page, 'bike-back');
  };
  const pressed = (on: boolean) => until((on) => document.querySelector('[data-test="job-done"]')?.getAttribute('aria-pressed') === String(on), on);

  await click(page, 'bike-a');
  expect((await text('service-line')).includes('Due now'), `the service line says "${await text('service-line')}"`);
  await until(() => !document.querySelector<HTMLElement>('.chainmark')!.hidden);
  await page.locator('.chainmark').click({ force: true });
  expect(await view(page) === 'bike:a:service', 'the mark on the chain does not open Service');
  const order = await rows();
  expect(order[0] === 'chain-care', `the job due first is not on top (${order})`);
  await click(page, 'job-chain-care');
  await click(page, 'job-done');
  expect(await pressed(true) && (await stored('a')).done['chain-care'].at(-1) === ago(0), `"Done today" is not kept (${(await stored('a')).done['chain-care']}, today ${ago(0)})`);
  expect((await rows()).join() === order.join(), 'the order of the jobs jumps under the finger');
  expect(await text('job-last') === 'Last done: todayHistory', `after "Done today" it says "${await text('job-last')}"`);
  await shot('01-done');
  await click(page, 'job-done');
  expect(await pressed(false) && !(await stored('a')).done['chain-care'].includes(ago(0)), 'a second press does not undo it');

  // To a guide and back: the page is as it was left.
  await click(page, 'job-adjust-rear-shifting');
  await click(page, 'job-how');
  expect((await view(page)).startsWith('journey:'), `"Show me how" opened "${await view(page)}"`);
  await page.goBack();
  expect(await until(viewIs, 'bike:a:service'), `Back from the guide leads to "${await view(page)}"`);
  expect(await page.locator('[data-test="job-adjust-rear-shifting"]').getAttribute('aria-expanded') === 'true', 'the open job is closed after the guide');

  // The history: take a day away and put it back, move one, add one; never a day to come.
  await click(page, 'job-chain-care');
  await click(page, 'job-last');
  expect(await page.locator('[data-test^="day-2"]').count() === 2, 'the history does not list both days');
  await page.locator(`[data-test="day-${ago(40)}"] [data-test="remove"]`).click();
  expect(!(await stored('a')).done['chain-care'].includes(ago(40)), 'Remove does not take the day away');
  await page.locator(`[data-test="gone-${ago(40)}"] [data-test="put-back"]`).click();
  expect((await stored('a')).done['chain-care'].join() === [ago(60), ago(40)].join(), 'Put back does not bring the day back');
  const pick = async (sel: string, day: string) => {
    await page.locator(sel).fill(day);
    // not `locator.blur()`: where `fill` already redrew the page the field is gone, and that waits 30 s for it
    await page.locator(sel).evaluateAll((all) => all.forEach((e) => (e as HTMLElement).blur()));
  };
  await pick(`[data-test="day-${ago(40)}"] [data-test="day"]`, ago(10));
  expect(await until((d) => !!document.querySelector(`[data-test="day-${d}"]`), ago(10)) && (await stored('a')).done['chain-care'].join() === [ago(60), ago(10)].join(), 'a day cannot be moved');
  await pick('[data-test="add-day"]', ago(20));
  expect(await until((d) => !!document.querySelector(`[data-test="day-${d}"]`), ago(20)) && (await stored('a')).done['chain-care'].length === 3, 'a day cannot be added');
  await pick('[data-test="add-day"]', ago(-3));
  expect((await stored('a')).done['chain-care'].length === 3, 'a day to come is taken');
  await shot('02-history');
  await home();

  // What a check found: first in the line and the list; done clears it, undo brings it back.
  await click(page, 'bike-b');
  expect((await text('service-line')).startsWith('Do not ride'), `a crooked derailleur's service line says "${await text('service-line')}"`);
  await click(page, 'service-line');
  expect((await rows())[0] === 'derailleur-check-at-shop' && await text('urgent') === 'Do not ride until this is fixed', 'the finding is not on top in plain words');
  expect(await page.locator('[data-test="clock-derailleur-check-at-shop"] .bar').count() === 0, 'a job without an interval has a bar');
  await click(page, 'job-derailleur-check-at-shop');
  await shot('03-finding');
  await click(page, 'job-done');
  expect(await until(() => !document.querySelector('[data-test="urgent"]')) && await text('service-status') === 'Nothing due', `once done it still says "${await text('service-status')}"`);
  await click(page, 'job-done');
  expect(await until(() => !!document.querySelector('[data-test="urgent"]')) && await text('service-status') === 'Do not ride', 'undo does not bring the finding back');
  await home();

  // The first questions. A new bike starts its clocks today; a bike of unknown past is offered the check.
  await open('new');
  await page.locator('[data-test="km-month"]').fill('150');
  // straight on to the next question, without Save: both answers count
  await click(page, 'serviced-new');
  expect(await until(() => !document.querySelector('[data-test="ask-pace"]')) && (await stored('new')).pace?.[0].km === 150, 'the distance per month is not kept');
  expect(await until(() => !document.querySelector('[data-test="ask-serviced"]')) && await text('service-status') === 'Nothing due', `a new bike says "${await text('service-status')}"`);
  await home();
  await open('used');
  await shot('04-questions');
  await page.locator('[data-test="km-month"]').fill('60');
  await click(page, 'km-save');
  expect(await until(() => !document.querySelector('[data-test="ask-pace"]')) && (await stored('used')).pace[0].km === 60, 'Save does not keep the distance per month');
  await click(page, 'serviced-unsure');
  expect(await until(() => !document.querySelector('[data-test="ask-serviced"]')) && await page.locator('.clock.none').count() === 2, '"Not sure" does not leave the clocks open');
  await click(page, 'service-check');
  expect((await view(page)).startsWith('journey:'), 'the check does not start on this bike');
  await page.goBack();
  await until(viewIs, 'bike:used:service');
  await page.evaluate(() => { const a = (window as any).__app; a.store.bike('used').serviceAsked = false; a.render(); });
  await pick('[data-test="serviced-day"]', ago(30));
  expect(await until(() => !document.querySelector('[data-test="ask-serviced"]')) && Object.values((await stored('used')).done).flat().join() === [ago(30), ago(30)].join(), 'a picked day does not count for every job');
});

const riding = (browser: Browser): Promise<Result> => onGarage(browser, 'extras/bike-riding', [USED, fresh('new')], async ({ page, expect, shot, text, stored, until }) => {
  const chosen = () => page.locator('.col[aria-pressed="true"]').evaluateAll((all) => all.map((e) => (e as HTMLElement).dataset.test!.slice(6)).join());
  const km = () => page.locator('[data-test="riding-km"]').inputValue();
  const middle = async (i: number): Promise<[number, number]> => {
    const b = (await page.locator(`[data-test="month-${i}"]`).boundingBox())!;
    return [b.x + b.width / 2, b.y + b.height / 2];
  };
  await click(page, 'bike-a');
  await click(page, 'service-line');
  await click(page, 'riding');
  expect(await view(page) === 'bike:a:riding' && await chosen() === '7' && await km() === '300', `the graph opens on ${await chosen()} with ${await km()} km`);
  // a finger is a pointer to the graph; the mouse plays it in both browsers
  await page.mouse.move(...await middle(4));
  await page.mouse.down();
  await page.mouse.move(...await middle(2), { steps: 5 });
  await page.mouse.up();
  expect(await chosen() === '2,3,4', `a swipe across three months chose ${await chosen()}`);
  await click(page, 'riding-zero');
  expect(await km() === '0' && (await text('month-3')).startsWith('0') && !(await text('month-1')).startsWith('0'), '"Set to 0" does not change the chosen months only');
  await shot('01-three-months');
  await click(page, 'riding-more');
  expect(await km() === '50', `one step up from 0 is ${await km()}`);
  // typed, then another month tapped at once: the number belongs to the months chosen before
  await page.locator('[data-test="riding-km"]').fill('80');
  await page.mouse.click(...await middle(5));
  expect((await text('month-2')).startsWith('80') && (await text('month-5')).startsWith('300') && await chosen() === '5', `after typing and a tap: ${await text('month-2')}, ${await text('month-5')}`);
  // keys: Enter chooses one, Shift and Enter all up to it
  await page.locator('[data-test="month-1"]').focus();
  await page.keyboard.press('Enter');
  await page.locator('[data-test="month-3"]').focus();
  await page.keyboard.press('Shift+Enter');
  expect(await chosen() === '1,2,3' && await page.locator('[data-test="riding-km"]').getAttribute('placeholder') === 'mixed', `Shift and Enter chose ${await chosen()}`);
  await page.locator('[data-test="month-7"]').focus();
  await page.keyboard.press('Enter');
  await page.locator('[data-test="riding-km"]').fill('9000');
  await page.keyboard.press('Enter');
  expect(await km() === '300', 'more than 5000 km a month is taken');
  await page.locator('[data-test="riding-km"]').fill('5000');
  await page.keyboard.press('Enter');
  expect((await stored('a')).pace.at(-1).km === 5000 && (await text('riding-due')).includes('due now'), 'the jobs below do not follow the distance');
  await page.goBack();
  expect(await until(viewIs, 'bike:a:service'), 'Back does not lead to Service');
  await click(page, 'bike-back');
  await click(page, 'bike-back');

  await click(page, 'bike-new');
  await click(page, 'service-line');
  await click(page, 'riding');
  expect(await page.locator('.col:disabled').count() === 7 && /^First say/.test(await text('riding-hint')), 'without a distance per month single months can be changed');
  await click(page, 'riding-more');
  expect(await page.locator('.col:disabled').count() === 0 && (await stored('new')).pace[0].km === 50, 'the first distance per month is not kept');
});

export const tests: E2eTest[] = [{ id: 'extras/bike-service', run: service }, { id: 'extras/bike-riding', run: riding }];
