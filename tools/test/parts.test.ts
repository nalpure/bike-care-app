// The parts a tutorial is admitted by: families, manuals and the derailleurs that name them, as the check reads them.

import { afterEach, describe, expect, it } from 'vitest';
import { knownBike } from '../../core/known.js';
import { errorsOf, Sandbox, show } from './helpers.js';

describe('families of parts', () => {
  let box: Sandbox;
  afterEach(() => box?.dispose());

  it('a family and a manual that do not exist', () => {
    box = new Sandbox()
      .edit('content/derailleurs/sram.yaml', (d) => {
        d.components[1].family = 'sram-egale';
        d.components[2].manual = 'no-manual';
      })
      .edit('content/families.yaml', (d) => (d.families.find((f: any) => f.confused_with).confused_with[0].family = 'nobody'));
    const r = box.run();
    expect(errorsOf(r, 'part-refs').map((e) => e.id).sort(), show(r)).toEqual(['component sram-rd-nx-1-b1', 'component sram-rd-sx-1-b1', 'family sram-eagle']);
  });

  it("a part's bike knows the family's facts and its one sprocket count", () => {
    const data = {
      systems: [{ parts: [{ fact: 'drive.rd' }] }],
      components: [{ id: 'x1', slot: 'drive.rd', name: 'Velmar X1', family: 'x', sprockets: [12] }, { id: 'x2', slot: 'drive.rd', name: 'Velmar X2', family: 'x', sprockets: [6, 7] }],
      families: [{ id: 'x', name: 'X', facts: { 'drive.shifting': 'mechanical' }, drawing: { body: 'slim', cable: 'front', mount: 'hanger' } }],
    };
    expect(knownBike(data, { facts: { 'drive.rd': 'Velmar X1' } }).values).toEqual({ 'drive.rd': 'Velmar X1', 'drive.shifting': 'mechanical', 'drive.rear_speeds': 12 });
    expect(knownBike(data, { facts: { 'drive.rd': 'velmar x2' } }).values).toEqual({ 'drive.rd': 'velmar x2', 'drive.shifting': 'mechanical' });
  });
});
