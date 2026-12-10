// extras/full-screen: a card's 3D view turned in place, the next card flying from there, full screen.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser } from 'playwright';
import { SHOTS, click, viewAfter, standsStill, openTutorialCard, shot_fail, crashed, type E2eTest, type Result } from '../lib.js';

/**
 * A card's 3D view: it turns in place before full screen, and the next card flies from where
 * the user left the camera to its own view. Full screen covers the whole screen and has the help ("drag to turn")
 * and Focus / Bike, Focus on; the help is not on the card. Closing full screen flies back to the card's view.
 */
async function fullScreen(browser: Browser): Promise<Result> {
  const id = 'extras/full-screen';
  const W = 390;
  const H = 844;
  const ctx = await browser.newContext({ viewport: { width: W, height: H } });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const dir = join(SHOTS, 'phone', 'full-screen');
  mkdirSync(dir, { recursive: true });
  const expect = (ok: boolean, what: string) => ok || errors.push(what);
  // how far the camera is from where the card's view puts it (bike units)
  const offView = () => page.evaluate(() => {
    const s = (window as any).__app.stage;
    const d = s.v.camDest(s.v.camVp ?? s.cardView).p;
    return s.v.camera.position.distanceTo(d) as number;
  });
  const camAt = () => page.evaluate(() => (window as any).__app.stage.v.camera.position.toArray() as number[]);
  /** Waits until a turn's glide has stopped: its damping is per frame, and WebKit draws here at about 14 frames a second. */
  const still = async () => {
    let a = await camAt();
    for (let i = 0; i < 40; i++) {
      await page.waitForTimeout(200);
      const b = await camAt();
      if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 0.002) return;
      a = b;
    }
  };
  const settled = (what: string) => page.waitForFunction(() => {
    const s = (window as any).__app.stage;
    const d = s.v.camDest(s.v.camVp ?? s.cardView).p;
    return s.v.camera.position.distanceTo(d) < 0.01;
  }, null, { timeout: 20000 }).then(() => true, () => errors.push(what));
  try {
    const want = await openTutorialCard(page);
    await page.waitForFunction(() => !!(window as any).__app.stage.v?.model, null, { timeout: 20000 });
    await settled('the camera never came to rest on the card\'s view');
    const help = page.locator('.stage3d .pcard');
    expect(!(await help.isVisible()), 'the 3D help ("drag to turn") shows on the card, outside full screen');

    // Turn the view on the card: the camera stays where the user leaves it.
    const box = (await page.locator('.cardstage').boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let i = 1; i <= 10; i++) await page.mouse.move(x + 14 * i, y + 3 * i);
    await page.mouse.up();
    await still();
    const turned = await offView();
    expect(turned > 0.2, `the 3D view does not turn before full screen (the camera is ${turned.toFixed(3)} from the card's view)`);
    const p = await camAt();
    await page.waitForTimeout(800); // a fixed time on purpose: the camera must not move within it
    const p2 = await camAt();
    expect(Math.hypot(p[0] - p2[0], p[1] - p2[1], p[2] - p2[2]) < 0.01, 'the turned view springs back by itself');
    await page.screenshot({ path: join(dir, '01-turned.png') });

    // The next card flies from there to its own view.
    await page.keyboard.press('PageDown');
    const next = await viewAfter(page, want);
    expect(next !== want, 'Page Down did not go on to the next card');
    const from = await page.evaluate(() => (window as any).__app.stage.v.tw?.p0?.toArray() as number[] | undefined);
    expect(!!from && Math.hypot(from[0] - p[0], from[1] - p[1], from[2] - p[2]) < 0.05, `the next card's flight does not start where the user left the camera (${from?.map((n) => n.toFixed(2))} vs ${p.map((n) => n.toFixed(2))})`);
    await settled('the camera did not fly to the next card\'s view');

    // Full screen covers the whole screen; the help and Focus / Bike show there, Focus on.
    await click(page, 'explore');
    await standsStill(page, '.stage3d').catch(() => undefined); // the checks below say what is wrong
    const cover = await page.evaluate(([w, hgt]) => {
      const st = document.querySelector<HTMLElement>('.stage3d')!.getBoundingClientRect();
      const corner = document.elementFromPoint(20, 20);
      if (Math.round(st.left) !== 0 || Math.round(st.top) !== 0 || Math.round(st.width) !== w || Math.round(st.height) !== hgt) return `full screen is ${Math.round(st.width)}x${Math.round(st.height)} at ${Math.round(st.left)},${Math.round(st.top)}, not the whole ${w}x${hgt} screen`;
      if (!corner?.closest('.stage3d')) return `full screen does not cover the card's buttons (top left is ${corner?.className})`;
      return '';
    }, [W, H]);
    expect(!cover, cover);
    expect(await help.isVisible(), 'no 3D help in full screen');
    const hh = (await help.boundingBox())?.height ?? 0;
    expect(hh > 0 && hh <= 48, `the 3D help is not small (${Math.round(hh)} px high)`);
    const seg = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.stage3d .seg button')].map((b) => `${b.textContent?.trim()}:${b.getAttribute('aria-pressed')}`).join(','));
    expect(seg === 'Focus:true,Bike:false', `full screen does not offer Focus (on) and Bike (${seg})`);
    await page.screenshot({ path: join(dir, '02-full.png') });

    // Turned in full screen, then closed: back to the card's view.
    await page.mouse.move(W / 2, H / 2);
    await page.mouse.down();
    for (let i = 1; i <= 10; i++) await page.mouse.move(W / 2 - 14 * i, H / 2);
    await page.mouse.up();
    await still();
    expect(await offView() > 0.2, 'the 3D view does not turn in full screen');
    await click(page, 'explore-close');
    await settled('closing full screen did not bring the camera back to the card\'s view');
    await page.screenshot({ path: join(dir, '03-closed.png') });
    return { id, ending: 'ok', expected: 'ok', error: errors.length ? errors.join('; ') : undefined };
  } catch (e: any) {
    await shot_fail(page, dir);
    return { id, ending: 'crashed', expected: 'ok', error: crashed(e) };
  } finally {
    await ctx.close();
  }
}

export const tests: E2eTest[] = [{ id: 'extras/full-screen', run: fullScreen }];
