import { describe, expect, it } from 'vitest';

import { boundsOfTowns, parseTownMap } from '../src/data/boundaries.ts';
import boundariesJson from '../src/data/boundaries.json';
import municipalitiesJson from '../src/data/municipalities.json';
import { parseDirectory, shortName } from '../src/data/municipalityDirectory.ts';

const map = parseTownMap(boundariesJson);
const directory = parseDirectory(municipalitiesJson);

describe('the map of towns', () => {
  it('has one shape for every municipality', () => {
    expect(map.shapes.map((shape) => shape.stateCode).sort()).toEqual(
      directory.map((municipality) => municipality.stateCode).sort(),
    );
  });

  it('keeps every shape inside the map', () => {
    for (const { stateCode, path, bounds } of map.shapes) {
      const [left, top, right, bottom] = bounds;

      expect(path, stateCode).toMatch(/^M.*z$/i);
      expect(left, stateCode).toBeGreaterThanOrEqual(0);
      expect(top, stateCode).toBeGreaterThanOrEqual(0);
      expect(right, stateCode).toBeLessThanOrEqual(map.width);
      expect(bottom, stateCode).toBeLessThanOrEqual(map.height);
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
});

describe('shortName', () => {
  it('leaves out the type of municipality, except for cities', () => {
    const names = directory.map(shortName);

    expect(names).toContain('Metuchen');
    expect(names).toContain('West Windsor');
    expect(names).toContain('Jersey City');
  });
});
