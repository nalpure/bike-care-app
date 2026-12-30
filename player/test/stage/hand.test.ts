// The fingers on the bike page's bike (hand.ts): seen from all around, closer up, and home again.

import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Hand } from '../../src/stage/hand.js';

const SIDE = new Vector3(0, 0, 1);
const REST = { held: false, still: false, flat: false };
const wait = (h: Hand, s: number, o = REST) => { for (let t = 0; t < s; t += 0.016) h.step(0.016, o); };
/** a slow drag that ends at rest, so the bike does not turn on by itself */
const drag = (h: Hand, dx: number, dy: number) => {
  for (let i = 0; i < 40; i++) h.turn(dx / 40, dy / 40, 0.016, SIDE);
  h.turn(0, 0, 0.016, SIDE);
};
/** Where a point of the target's plane (halves of the look's height) is in the picture, seen from the side. */
const seen = (h: Hand, x: number, y: number) => [(x - h.shift().x) * h.zoom, (y - h.shift().y) * h.zoom];

describe('the fingers on the bike', () => {
  it('dragging sideways shows the other side and goes on all the way around', () => {
    const h = new Hand();
    let far = 1;
    for (let i = 0; i < 40; i++) {
      drag(h, 20, 0);
      far = Math.min(far, h.dir(SIDE).z);
    }
    expect(far, 'the other side of the bike never shows').toBeLessThan(-0.95);
    expect(h.dir(SIDE).z, 'it stops before it is around').toBeGreaterThan(0.9);
  });

  it('dragging down shows the bike from above, up from below, never upside down', () => {
    const h = new Hand();
    drag(h, 0, 2000);
    expect(h.dir(SIDE).y, 'from above').toBeGreaterThan(0.98);
    expect(h.dir(SIDE).z, 'it tips over').toBeGreaterThan(0);
    drag(h, 0, -200);
    expect(h.dir(SIDE).y, 'the way back starts late').toBeLessThan(0.2);
    drag(h, 0, -2000);
    expect(h.dir(SIDE).y, 'from below').toBeLessThan(-0.98);
  });

  it('stays where the finger left it', () => {
    const h = new Hand();
    drag(h, 150, 80);
    const was = h.dir(SIDE);
    wait(h, 6);
    expect(was.angleTo(SIDE), 'it did not turn').toBeGreaterThan(0.5);
    expect(h.dir(SIDE).angleTo(was)).toBeLessThan(0.05);
  });

  it('a pinch zooms, and what is under the fingers stays there', () => {
    const h = new Hand();
    h.pinch(2.5, [0.4, -0.3], [0.4, -0.3], SIDE, 1);
    expect(h.zoom).toBeCloseTo(2.5);
    const [x, y] = seen(h, 0.4, -0.3);
    expect(x).toBeCloseTo(0.4);
    expect(y).toBeCloseTo(-0.3);
    h.pinch(1, [0.4, -0.3], [0.2, -0.1], SIDE, 1);
    expect(seen(h, 0.4, -0.3)[0], 'two fingers do not move the picture').toBeCloseTo(0.2);
  });

  it('zooms in up to a limit; zoomed out, the whole look is back in the middle', () => {
    const h = new Hand();
    h.pinch(100, [0.5, 0.5], [0.5, 0.5], SIDE, 1);
    expect(h.zoom).toBeGreaterThan(4);
    expect(h.zoom).toBeLessThan(10);
    h.pinch(0.001, [0, 0], [0, 0], SIDE, 1);
    expect(h.zoom).toBe(1);
    expect(h.shift().length()).toBeCloseTo(0);
  });

  it('another look starts from its own view, by the short way', () => {
    const h = new Hand();
    for (let i = 0; i < 5; i++) drag(h, 160, 10);
    h.pinch(3, [0.4, 0], [0.4, 0], SIDE, 1);
    expect(h.zoom, 'it did not zoom').toBeCloseTo(3);
    h.goHome();
    wait(h, 3);
    expect(h.dir(SIDE).angleTo(SIDE)).toBeLessThan(0.01);
    expect(h.zoom).toBeCloseTo(1, 2);
    expect(h.shift().length()).toBeLessThan(0.01);
  });

  it('over the geometry the bike gives a little and springs back, but keeps the zoom', () => {
    const h = new Hand();
    h.pinch(2, [0, 0], [0, 0], SIDE, 1);
    drag(h, 100, 0);
    wait(h, 2, { ...REST, flat: true });
    expect(h.dir(SIDE).angleTo(SIDE)).toBeLessThan(0.01);
    expect(h.zoom).toBeCloseTo(2);
  });
});
