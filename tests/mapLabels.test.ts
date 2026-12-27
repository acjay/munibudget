import { describe, expect, it } from 'vitest';

import { boundsOfTowns, parseTownMap } from '../src/data/boundaries.ts';
import boundariesJson from '../src/data/boundaries.json';
import municipalitiesJson from '../src/data/municipalities.json';
import { parseDirectory } from '../src/data/municipalityDirectory.ts';
import { parseTowns } from '../src/data/townFacts.ts';
import townsJson from '../src/data/towns.json';
import { placeLabels, ringsOfPath, type LabelItem, type PlacedLabel, type Point } from '../src/sections/mapLabels.ts';
import { itemsToName } from '../src/sections/mapNameItems.ts';

const map = parseTownMap(boundariesJson);
const directory = parseDirectory(municipalitiesJson);
const towns = parseTowns(townsJson);
const focal = towns.find((town) => town.key === 'metuchen')!;
const compared = towns.filter((town) => ['edison', 'highland-park', 'perth-amboy'].includes(town.key));
const counties = [...new Set(directory.map((municipality) => municipality.county))];

/** The map's space on a computer and on a phone, in pixels. */
const SIZES = { computer: { width: 497, height: 354 }, phone: { width: 390, height: 315 } };

/** A stand-in for a browser's measuring, with letters a little wider than the page's font has on average. */
const measure = (text: string, fontSize: number): number => text.length * fontSize * 0.55;

/** Places the names of a county's towns, or of the counties, in a space of a size. */
function labelsFor(county: string | null, { width, height }: { width: number; height: number }): PlacedLabel[] {
  const codes = new Set(
    directory.filter((municipality) => municipality.county === county).map((municipality) => municipality.stateCode),
  );
  const [left, top, right, bottom] = boundsOfTowns(
    map,
    map.shapes.filter((shape) => codes.has(shape.stateCode)),
  );
  const scale = Math.min((width - 28) / (right - left), (height - 28) / (bottom - top));
  const placing = {
    scale,
    offsetX: width / 2 - ((left + right) / 2) * scale,
    offsetY: height / 2 - ((top + bottom) / 2) * scale,
  };
  const items = itemsToName({ map, directory, towns, focal, compared, county }, placing);

  return placeLabels({ items, width, height, keepClear: [], measure });
}

/** The pairs of names that overlap, by the box around their letters. */
function overlappingNames(labels: PlacedLabel[]): string[] {
  const boxes = labels.map(({ lines, fontSize, x, y }) => ({
    name: lines.join(' '),
    halfWidth: Math.max(...lines.map((line) => measure(line, fontSize))) / 2,
    halfHeight: (lines.length * fontSize) / 2,
    x,
    y,
  }));

  return boxes.flatMap((first, index) =>
    boxes
      .slice(index + 1)
      .filter(
        (second) =>
          Math.abs(first.x - second.x) < first.halfWidth + second.halfWidth &&
          Math.abs(first.y - second.y) < first.halfHeight + second.halfHeight,
      )
      .map((second) => `${first.name} and ${second.name}`),
  );
}

/** A rectangle to name. */
function rectangle(name: string, [left, top]: Point, [right, bottom]: Point, mustShow: boolean): LabelItem {
  const ring: Point[] = [
    [left, top],
    [right, top],
    [right, bottom],
    [left, bottom],
  ];

  return { key: name, name, isBold: false, mustShow, towns: [[ring]] };
}

describe('ringsOfPath', () => {
  it('reads each ring from its start and the steps from it', () => {
    expect(ringsOfPath('M10 20l5 0 0 -5zM1 2l3 4z')).toEqual([
      [
        [10, 20],
        [15, 20],
        [15, 15],
      ],
      [
        [1, 2],
        [4, 6],
      ],
    ]);
  });
});

describe('placeLabels', () => {
  const space = { width: 400, height: 300, keepClear: [], measure };

  it('puts a name in the middle of a shape with room for it', () => {
    const [label] = placeLabels({ ...space, items: [rectangle('Edison', [100, 100], [200, 200], false)] });

    expect(label.lines).toEqual(['Edison']);
    expect(label.leader).toBeNull();
    expect(Math.abs(label.x - 150)).toBeLessThanOrEqual(2);
    expect(Math.abs(label.y - 150)).toBeLessThanOrEqual(2);
  });

  it('splits a name in two for a narrow shape', () => {
    const [label] = placeLabels({ ...space, items: [rectangle('Highland Park', [100, 100], [156, 200], false)] });

    expect(label.lines).toEqual(['Highland', 'Park']);
  });

  it('puts a name that does not fit beside the map, with a line that ends in its shape', () => {
    const [label] = placeLabels({ ...space, items: [rectangle('Metuchen', [100, 100], [120, 120], true)] });
    const [x, y] = label.leader!.to;

    expect(x > 100 && x < 120 && y > 100 && y < 120).toBe(true);
    expect(label.x < 100 || label.x > 120).toBe(true);
  });

  it('keeps a name beside the map off a button', () => {
    const button = { left: 0, top: 0, right: 118, bottom: 46 };
    const items = [rectangle('Dunellen', [100, 20], [120, 40], true), rectangle('Wide', [110, 60], [380, 200], false)];
    const label = placeLabels({ ...space, keepClear: [button], items }).find(({ key }) => key === 'Dunellen')!;

    expect(label.x > button.right || label.y > button.bottom).toBe(true);
  });

  it('leaves out a name that need not show, if its line would be long', () => {
    const items = [
      rectangle('Large', [10, 10], [390, 290], false),
      rectangle('Surrounded', [190, 140], [210, 160], false),
    ];

    expect(placeLabels({ ...space, items }).map((label) => label.key)).toEqual(['Large']);
  });
});

describe('itemsToName', () => {
  it.each([
    ['Monmouth', ['Freehold Borough', 'Freehold Township', 'Howell']],
    ['Burlington', ['Bordentown City', 'Bordentown Township', 'Medford']],
  ])('gives towns in %s County that differ only in their type their full names', (county, expected) => {
    const items = itemsToName({ map, directory, towns, focal, compared, county }, { scale: 1, offsetX: 0, offsetY: 0 });

    expect(items.map((item) => item.name)).toEqual(expect.arrayContaining(expected));
  });
});

describe.each(Object.entries(SIZES))('the names on the map on a %s', (_device, size) => {
  it('include every county', () => {
    const labels = labelsFor(null, size);

    expect(labels.map((label) => label.lines.join(' ')).sort()).toEqual([...counties].sort());
    expect(overlappingNames(labels)).toEqual([]);
  });

  it.each(counties)('do not overlap in %s County, or leave the space', (county) => {
    const labels = labelsFor(county, size);

    expect(overlappingNames(labels)).toEqual([]);
    for (const { x, y, lines, fontSize } of labels) {
      const halfWidth = Math.max(...lines.map((line) => measure(line, fontSize))) / 2;

      expect(x - halfWidth).toBeGreaterThanOrEqual(0);
      expect(x + halfWidth).toBeLessThanOrEqual(size.width);
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(size.height);
    }
  });

  it('include the towns that the reader chose', () => {
    const keys = labelsFor('Middlesex', size).map((label) => label.key);

    expect(keys).toEqual(expect.arrayContaining([focal, ...compared].map((town) => town.stateCode)));
  });
});
