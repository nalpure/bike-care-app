// Adding a bike by name, field by field (engine/addbike.ts) over the bundle's fictional catalog: each field offers
// only what exists under the one above, typed text is kept, and a match is stored as the catalog model.

import { describe, expect, it } from 'vitest';
import { knownBike } from '../../core/known.js';
import { choose, defaultName, fields, isNew, knownBySystem, match, newBike, nextField, NO_VERSION, NOT_SURE, options, ready, sizes, specOf, toldFacts, type Named } from '../src/engine/addbike.js';
import { bundleText } from './bundle.js';

const bundle = JSON.parse(bundleText);
const models = bundle.models;
const strada: Named = { brand: 'Corvana', model: 'Strada', version: 'SL 3' };
const DAY = '2026-12-09';

describe('each field offers what exists under the one above', () => {
  it('brands, then the brand\'s models, then the model\'s versions, then its years and "Not sure"', () => {
    expect(options(models, {}, 'brand')).toEqual(['Corvana', 'Brightwater', 'Lindholm']);
    expect(options(models, { brand: 'Corvana' }, 'model')).toEqual(['Strada', 'Terra']);
    expect(options(models, { brand: 'Corvana', model: 'Strada' }, 'version')).toEqual(['SL 3', 'SL 5']);
    expect(options(models, strada, 'year')).toEqual(['2019', '2020', '2021', '2022', '2023', NOT_SURE]);
  });

  it('typing filters the offer, case, spaces and punctuation ignored', () => {
    expect(options(models, {}, 'brand', 'bright')).toEqual(['Brightwater']);
    expect(options(models, { brand: 'Corvana', model: 'Strada' }, 'version', 'sl5')).toEqual(['SL 5']);
    expect(options(models, { brand: 'Lindholm' }, 'model', 'etour')).toEqual(['E-Tour']);
  });

  it('under a typed brand or model the catalog offers nothing but "No version" and "Not sure"', () => {
    expect(options(models, { brand: 'Acme' }, 'model')).toEqual([]);
    expect(options(models, { brand: 'Corvana', model: 'Roadster' }, 'version')).toEqual([NO_VERSION]);
    expect(options(models, { brand: 'Corvana', model: 'Roadster', version: NO_VERSION }, 'year')).toEqual([NOT_SURE]);
  });

  it('the version field is left out when the model has none', () => {
    const tour = choose(models, { brand: 'Brightwater' }, 'model', 'Tour Comfort');
    expect(fields(models, tour)).toEqual(['brand', 'model', 'year']);
    expect(tour.version).toBe(NO_VERSION);
    expect(nextField(models, tour)).toBe('year');
    expect(fields(models, { brand: 'Brightwater', model: 'City' })).toEqual(['brand', 'model', 'version', 'year']);
  });

  it('the next field to fill is the first one empty', () => {
    expect(nextField(models, {})).toBe('brand');
    expect(nextField(models, { brand: 'Corvana' })).toBe('model');
    expect(nextField(models, { ...strada, year: '2022' })).toBeUndefined();
  });
});

describe('choosing and typing', () => {
  it('typed text that names an option takes the catalog\'s spelling; other text is kept as typed', () => {
    expect(choose(models, {}, 'brand', ' corvana ').brand).toBe('Corvana');
    expect(choose(models, { brand: 'Corvana', model: 'Strada' }, 'version', 'sl3').version).toBe('SL 3');
    expect(choose(models, {}, 'brand', 'Acme Bikes ').brand).toBe('Acme Bikes');
  });

  it('a new choice clears the fields below it', () => {
    expect(choose(models, { ...strada, year: '2022' }, 'model', 'Terra')).toEqual({ brand: 'Corvana', model: 'Terra' });
  });

  it('"Use what I typed" is offered only for text that is not an option', () => {
    expect(isNew(models, {}, 'brand', 'CORVANA')).toBe(false);
    expect(isNew(models, {}, 'brand', 'Acme')).toBe(true);
    expect(isNew(models, {}, 'brand', '  ')).toBe(false);
  });

  it('a typed year must be a number (its range is the fact\'s, checked by numberProblem)', () => {
    expect(isNew(models, strada, 'year', '2018')).toBe(true);
    expect(isNew(models, strada, 'year', 'soon')).toBe(false);
  });
});

describe('matching the catalog', () => {
  it('brand, model and version name a model; the year does not', () => {
    expect(match(models, strada)?.id).toBe('corvana-strada-sl3');
    expect(match(models, { brand: 'Brightwater', model: 'Tour Comfort', version: NO_VERSION })?.id).toBe('brightwater-tour-comfort');
    expect(match(models, { brand: 'Corvana', model: 'Strada' })).toBeUndefined();
    expect(match(models, { brand: 'Corvana', model: 'Strada', version: 'SL 9' })).toBeUndefined();
  });

  it('a bike needs a brand and a model', () => {
    expect(ready({ brand: 'Corvana' })).toBe(false);
    expect(ready({ brand: 'Acme', model: 'Roadster' })).toBe(true);
  });

  it('is named brand, model and version', () => {
    expect(defaultName(strada)).toBe('Corvana Strada SL 3');
    expect(defaultName({ brand: 'Brightwater', model: 'Tour Comfort', version: NO_VERSION })).toBe('Brightwater Tour Comfort');
  });
});

describe('what a new bike stores', () => {
  it('a catalog bike: its model and year, no told facts', () => {
    const n = { ...strada, year: '2022' };
    expect(specOf(models, n)).toEqual({ model: 'corvana-strada-sl3', year: 2022 });
    expect(toldFacts(models, n)).toEqual({});
  });

  it('"Not sure" leaves the year out, so only what every year shares is known', () => {
    expect(specOf(models, { ...strada, year: NOT_SURE })).toEqual({ model: 'corvana-strada-sl3' });
  });

  it('a year the model does not list is told, and the model stays without a year', () => {
    const n = { ...strada, year: '2018' };
    expect(specOf(models, n)).toEqual({ model: 'corvana-strada-sl3' });
    expect(toldFacts(models, n)).toEqual({ 'bike.year': 2018 });
  });

  it('a bike the catalog does not have: every typed field is told', () => {
    const n = { brand: 'Acme', model: 'Roadster', version: NO_VERSION, year: '2015' };
    expect(specOf(models, n)).toBeUndefined();
    expect(toldFacts(models, n)).toEqual({ 'bike.brand': 'Acme', 'bike.model': 'Roadster', 'bike.year': 2015 });
  });

  it('frame size and colour: the size goes into the model, the colour is told and dated', () => {
    expect(sizes(models, strada)).toEqual(['56']);
    expect(sizes(models, { brand: 'Acme', model: 'Roadster' })).toEqual([]);
    const b = newBike(models, { ...strada, year: '2022' }, { size: '56', colour: '#aa2233' }, DAY);
    expect(b).toEqual({
      name: 'Corvana Strada SL 3',
      facts: { 'bike.colour': '#aa2233' },
      from: { 'bike.colour': { date: DAY } },
      spec: { model: 'corvana-strada-sl3', year: 2022, size: '56' },
    });
  });

  it('a size the model does not list is not stored', () => {
    expect(specOf(models, strada, '61')).toEqual({ model: 'corvana-strada-sl3' });
  });
});

describe('what is now known, per system', () => {
  it('lists the known values and part names of each system with something known', () => {
    const known = knownBike(bundle, { facts: {}, spec: { model: 'corvana-strada-sl3', year: 2022 } });
    const list = knownBySystem(bundle.systems, known.values);
    expect(list.map((x) => x.system.id)).toEqual(['frame', 'cockpit', 'gears', 'brakes', 'wheels']);
    const gears = list.find((x) => x.system.id === 'gears')!;
    expect(gears.values).toContainEqual(['drive.gear_type', 'derailleur']);
    expect(gears.parts).toEqual(['Velmar R11', 'Velmar R']);
  });

  it('nothing known, nothing listed', () => {
    expect(knownBySystem(bundle.systems, {})).toEqual([]);
  });
});
