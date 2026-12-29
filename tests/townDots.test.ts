import { describe, expect, it } from 'vitest';

import { areaOfRings, placeDots, residentsPerDot } from '../src/charts/townDots.ts';
import { parseTownMap } from '../src/data/boundaries.ts';
import boundariesJson from '../src/data/boundaries.json';
import { TOWNS } from '../src/data/towns.ts';
import { CHARACTERISTICS, rankPhrase } from '../src/metrics/characteristics.ts';
import { ringsOfPath, type Point } from '../src/sections/mapLabels.ts';

const map = parseTownMap(boundariesJson);
const square: Point[] = [
  [0, 0],
  [100, 0],
  [100, 100],
  [0, 100],
];
const hole: Point[] = [
  [25, 25],
  [25, 75],
  [75, 75],
  [75, 25],
];

describe('townDots', () => {
  it('leaves a hole out of a shape, for its area and its dots', () => {
    const dots = placeDots([square, hole], 48);

    expect(areaOfRings([square, hole])).toBe(7500);
    expect(dots).toHaveLength(48);
    expect(dots.filter(([x, y]) => x > 25 && x < 75 && y > 25 && y < 75)).toEqual([]);
  });

  it('uses the fewest residents per dot that keeps the dots apart in every town', () => {
    expect(residentsPerDot([{ population: 1000, area: 2500 }])).toBe(50);
    expect(
      residentsPerDot([
        { population: 1000, area: 2500 },
        { population: 50_000, area: 2500 },
      ]),
    ).toBe(500);
  });

  it('draws close to the right number of dots, for every town, at the right scale', () => {
    const wrongCounts: string[] = [];
    const ratios: number[] = [];
    for (const town of TOWNS) {
      const shape = map.shapes.find(({ stateCode }) => stateCode === town.stateCode);
      const rings = ringsOfPath(shape?.path ?? '');
      const count = Math.max(1, Math.round(town.population.value / 500));
      const drawn = placeDots(rings, count).length;
      if (Math.abs(drawn - count) > Math.max(1, count * 0.02)) {
        wrongCounts.push(`${town.key}: ${drawn}, not ${count}`);
      }

      ratios.push(areaOfRings(rings) / map.unitsPerMile ** 2 / town.landArea.value);
    }

    expect(wrongCounts).toEqual([]);

    // Shapes include water, which some towns have a lot of, so only the middle town's shape has to match its land.
    const middleRatio = ratios.sort((first, second) => first - second)[Math.floor(ratios.length / 2)];
    expect(middleRatio).toBeGreaterThan(0.98);
    expect(middleRatio).toBeLessThan(1.04);
    expect(ratios[0]).toBeGreaterThan(0.75);
  });
});

describe('rankPhrase', () => {
  it('counts from the nearer end, and says nothing for a tie or without other towns', () => {
    const [population] = CHARACTERISTICS;
    const [smallest, small, middle, large, largest] = [...TOWNS]
      .sort((first, second) => first.population.value - second.population.value)
      .filter((_, index) => index % 90 === 0);

    expect(rankPhrase(population, smallest, [large, small])).toBe('the fewest residents');
    expect(rankPhrase(population, small, [large, smallest, middle, largest])).toBe('the 2nd fewest residents');
    expect(rankPhrase(population, large, [smallest, small, middle, largest])).toBe('the 2nd most residents');
    expect(rankPhrase(population, largest, [large])).toBe('the most residents');
    expect(rankPhrase(population, small, [small, large])).toBeNull();
    expect(rankPhrase(population, small, [])).toBeNull();
  });
});
