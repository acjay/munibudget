import { describe, expect, it } from 'vitest';

import { boundsOfTowns, parseTownMap } from '../src/data/boundaries.ts';
import boundariesJson from '../src/data/boundaries.json';
import municipalitiesJson from '../src/data/municipalities.json';
import { parseDirectory, shortName } from '../src/data/municipalityDirectory.ts';
import { parseTowns } from '../src/data/townFacts.ts';
import townsJson from '../src/data/towns.json';

const map = parseTownMap(boundariesJson);
const directory = parseDirectory(municipalitiesJson);

describe('the map of towns', () => {
  it('has one shape for every municipality', () => {
    expect(map.shapes.map((shape) => shape.stateCode).sort()).toEqual(
      directory.map((municipality) => municipality.stateCode).sort(),
    );
  });

  it('keeps every shape, and the place for its name, inside the map', () => {
    for (const { stateCode, path, bounds, middle } of map.shapes) {
      const [left, top, right, bottom] = bounds;

      expect(path, stateCode).toMatch(/^M.*z$/i);
      expect(left, stateCode).toBeGreaterThanOrEqual(0);
      expect(top, stateCode).toBeGreaterThanOrEqual(0);
      expect(right, stateCode).toBeLessThanOrEqual(map.width);
      expect(bottom, stateCode).toBeLessThanOrEqual(map.height);
      expect(middle.x > left && middle.x < right && middle.y > top && middle.y < bottom, stateCode).toBe(true);
      expect(middle.room, stateCode).toBeGreaterThan(0);
    }
  });

  it('has bounds for a group of towns, and for the whole state when there are none', () => {
    const [first, second] = map.shapes;
    const [left, top, right, bottom] = boundsOfTowns(map, [first, second]);

    expect(left).toBe(Math.min(first.bounds[0], second.bounds[0]));
    expect(top).toBe(Math.min(first.bounds[1], second.bounds[1]));
    expect(right).toBe(Math.max(first.bounds[2], second.bounds[2]));
    expect(bottom).toBe(Math.max(first.bounds[3], second.bounds[3]));
    expect(boundsOfTowns(map, [])).toEqual([0, 0, map.width, map.height]);
  });

  it('draws Metuchen inside the box around Edison, which surrounds it', () => {
    const towns = parseTowns(townsJson);
    const [metuchen, edison] = ['metuchen', 'edison'].map((key) => {
      const stateCode = towns.find((town) => town.key === key)?.stateCode;

      return map.shapes.find((shape) => shape.stateCode === stateCode)!;
    });

    expect(metuchen.middle.x).toBeGreaterThan(edison.bounds[0]);
    expect(metuchen.middle.x).toBeLessThan(edison.bounds[2]);
    expect(metuchen.middle.y).toBeGreaterThan(edison.bounds[1]);
    expect(metuchen.middle.y).toBeLessThan(edison.bounds[3]);
  });
});

describe('shortName', () => {
  it('leaves out the type of municipality, except for cities', () => {
    const names = directory.map(shortName);

    expect(names).toContain('Metuchen');
    expect(names).toContain('West Windsor');
    expect(names).toContain('Jersey City');
  });
});
