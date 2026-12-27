/**
 * The placing of names on the town map: finds where the name of each county or town fits inside its shape,
 * and lines up the names that must show but do not fit beside the map, each with a line to its shape.
 *
 * - `ringsOfPath` reads a shape's outline from its SVG path.
 * - `placeLabels` places the names. It takes everything in pixels, and a function that measures text, so it
 *   does not need a browser.
 *
 * ## Method
 *
 * - **Inside a shape:** the shape becomes a grid of small cells, each in it or not, from which the share of any
 *   box that lies in the shape is quick to work out. A name goes where its box fits, as near the shape's
 *   center as it can. If it does not fit on one line, it is tried on two lines, then smaller, then crossing the
 *   shape's edge a little.
 * - **Beside the map:** names stand just outside the outline of all the shapes, on the side that is nearer, in
 *   the order of their shapes from top to bottom, so that their lines do not cross. The names that need not
 *   show go there too, while there is room: those near the edge, whose lines are short and touch no other name.
 */

/** A point in pixels: its x and y. */
export type Point = [number, number];

/** The edges of a box, in pixels. */
export type Box = { left: number; top: number; right: number; bottom: number };

/** Something to name on the map. */
export type LabelItem = {
  key: string;
  name: string;
  isBold: boolean;

  /** Whether the name must show, beside the map if it does not fit inside. */
  mustShow: boolean;

  /** The closed outlines of the towns that it covers: a list of rings for each town. */
  towns: Point[][][];
};

/** A line from a name beside the map to its shape. */
type Leader = { from: Point; to: Point };

/** A name's place. */
export type PlacedLabel = {
  key: string;

  /** The name, on one line or two. */
  lines: string[];
  fontSize: number;

  /** The center of the text. */
  x: number;
  y: number;

  /** The line from the name to its shape, or null for a name that is inside its shape. */
  leader: Leader | null;
};

/** The width of a text in pixels. */
export type MeasureText = (text: string, fontSize: number, isBold: boolean) => number;

type LabelRequest = {
  /** The items, the ones that matter most first. */
  items: LabelItem[];

  /** The size of the space that the map is in. */
  width: number;
  height: number;

  /** Places that names must not cover, such as a button on the map. */
  keepClear: Box[];
  measure: MeasureText;
};

const NORMAL_SIZE = 11;
const SMALL_SIZE = 9.5;

/** The distance between lines of text, and the height of its letters, as shares of the font's size. */
export const LINE_HEIGHT = 1.1;
const LETTER_HEIGHT = 0.75;

/** The least share of a name's box that must be in its shape, when all of it does not fit. */
const LOOSE_COVERAGE = 0.86;

/** The ways to fit a name in its shape, the best first. */
const FITS: { fontSize: number; lineCount: 1 | 2; leastCoverage: number }[] = [
  { fontSize: NORMAL_SIZE, lineCount: 1, leastCoverage: 1 },
  { fontSize: NORMAL_SIZE, lineCount: 2, leastCoverage: 1 },
  { fontSize: NORMAL_SIZE, lineCount: 1, leastCoverage: LOOSE_COVERAGE },
  { fontSize: SMALL_SIZE, lineCount: 1, leastCoverage: 1 },
  { fontSize: SMALL_SIZE, lineCount: 2, leastCoverage: 1 },
  { fontSize: SMALL_SIZE, lineCount: 1, leastCoverage: LOOSE_COVERAGE },
  { fontSize: SMALL_SIZE, lineCount: 2, leastCoverage: LOOSE_COVERAGE },
];

/** The width and height of a grid's cells, in pixels. */
const CELL = 2;

/** The least room between two names, in pixels. */
const NAME_GAP = 2;

/** The distance from the outline of the map to a name beside it, and from that name to its line, in pixels. */
const OUTSIDE_GAP = 16;
const LEADER_GAP = 3;

/** The distance between the lines of names beside the map, in pixels. */
const OUTSIDE_SPACING = 14;

/** The longest line to a name that need not show, in pixels. */
const LONGEST_OPTIONAL_LEADER = 75;

/** How far apart the boxes are that keep other names off a line, and half their size, in pixels. */
const LEADER_STEP = 4;
const LEADER_CLEARANCE = 2;

/** The numbers in a path. */
const PATH_NUMBER = /-?\d+/g;

/** The rings of a shape's path, which `scripts/build-boundaries.ts` writes as a start and steps from it: "M1 2l3 4z". */
export function ringsOfPath(path: string): Point[][] {
  return path
    .split('M')
    .slice(1)
    .map((ring) => {
      const numbers = (ring.match(PATH_NUMBER) ?? []).map(Number);
      let [x, y] = numbers;
      const points: Point[] = [[x, y]];
      for (let index = 2; index < numbers.length; index += 2) {
        x += numbers[index];
        y += numbers[index + 1];
        points.push([x, y]);
      }

      return points;
    });
}

/** A shape as a grid of cells. */
type Grid = {
  left: number;
  top: number;
  columns: number;
  rows: number;

  /** For each corner between cells, how many cells above it and to its left are in the shape. */
  sums: Int32Array;

  /** The average position of the shape's cells. */
  center: Point;
};

/** Makes the grid of some towns' shapes together. A cell is in a town if its center is. */
function gridOf(towns: Point[][][]): Grid {
  const points = towns.flat(2);
  const left = Math.min(...points.map(([x]) => x));
  const top = Math.min(...points.map(([, y]) => y));
  const columns = Math.max(1, Math.ceil((Math.max(...points.map(([x]) => x)) - left) / CELL));
  const rows = Math.max(1, Math.ceil((Math.max(...points.map(([, y]) => y)) - top) / CELL));
  const cells = new Uint8Array(columns * rows);

  for (const rings of towns) {
    // Where each row's middle crosses the outline. The town lies between each odd crossing and the next.
    const crossings: number[][] = Array.from({ length: rows }, () => []);
    for (const ring of rings) {
      ring.forEach(([startX, startY], index) => {
        const [endX, endY] = ring[(index + 1) % ring.length];
        const firstRow = Math.max(0, Math.ceil((Math.min(startY, endY) - top) / CELL - 0.5));
        for (let row = firstRow; row < rows; row += 1) {
          const y = top + (row + 0.5) * CELL;
          if (y >= Math.max(startY, endY)) {
            break;
          }

          crossings[row].push(startX + ((endX - startX) * (y - startY)) / (endY - startY));
        }
      });
    }

    crossings.forEach((line, row) => {
      line.sort((first, second) => first - second);
      for (let index = 0; index + 1 < line.length; index += 2) {
        const first = Math.max(0, Math.ceil((line[index] - left) / CELL - 0.5));
        const end = Math.min(columns, Math.ceil((line[index + 1] - left) / CELL - 0.5));
        cells.fill(1, row * columns + first, row * columns + Math.max(first, end));
      }
    });
  }

  const sums = new Int32Array((columns + 1) * (rows + 1));
  let [totalX, totalY, count] = [0, 0, 0];
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const cell = cells[row * columns + column];
      totalX += cell * column;
      totalY += cell * row;
      count += cell;
      const corner = (row + 1) * (columns + 1) + column + 1;
      sums[corner] = cell + sums[corner - 1] + sums[corner - columns - 1] - sums[corner - columns - 2];
    }
  }

  const center: Point =
    count === 0
      ? [left + (columns * CELL) / 2, top + (rows * CELL) / 2]
      : [left + (totalX / count + 0.5) * CELL, top + (totalY / count + 0.5) * CELL];

  return { left, top, columns, rows, sums, center };
}

/** The share of a box that is in a grid's shape, to the nearest cells. */
function coverageOf(grid: Grid, box: Box): number {
  const column = (x: number): number => Math.round((x - grid.left) / CELL);
  const row = (y: number): number => Math.round((y - grid.top) / CELL);
  const [left, right] = [column(box.left), Math.max(column(box.right), column(box.left) + 1)];
  const [top, bottom] = [row(box.top), Math.max(row(box.bottom), row(box.top) + 1)];
  const inColumns = (value: number): number => Math.min(grid.columns, Math.max(0, value));
  const inRows = (value: number): number => Math.min(grid.rows, Math.max(0, value));
  const sumAt = (atColumn: number, atRow: number): number =>
    grid.sums[inRows(atRow) * (grid.columns + 1) + inColumns(atColumn)];
  const covered = sumAt(right, bottom) - sumAt(left, bottom) - sumAt(right, top) + sumAt(left, top);

  return covered / ((right - left) * (bottom - top));
}

/** The points at the centers of a grid's cells that are in its shape, the nearest to a point first. */
function cellsNearest(grid: Grid, [nearX, nearY]: Point): Point[] {
  const points: { point: Point; distance: number }[] = [];
  for (let row = 0; row < grid.rows; row += 1) {
    for (let column = 0; column < grid.columns; column += 1) {
      const point: Point = [grid.left + (column + 0.5) * CELL, grid.top + (row + 0.5) * CELL];
      const [x, y] = point;
      if (coverageOf(grid, { left: x - CELL / 2, right: x + CELL / 2, top: y - CELL / 2, bottom: y + CELL / 2 }) > 0) {
        points.push({ point, distance: (x - nearX) ** 2 + (y - nearY) ** 2 });
      }
    }
  }

  return points.sort((first, second) => first.distance - second.distance).map(({ point }) => point);
}

function boxAround([x, y]: Point, width: number, height: number): Box {
  return { left: x - width / 2, right: x + width / 2, top: y - height / 2, bottom: y + height / 2 };
}

function isOverlapping(first: Box, second: Box): boolean {
  return (
    first.left < second.right && second.left < first.right && first.top < second.bottom && second.top < first.bottom
  );
}

/** A name on two lines, split at the space that makes them the narrowest, or null if it has no space. */
function splitInTwo(name: string, widthOf: (text: string) => number): string[] | null {
  const words = name.split(' ');
  const splits = words
    .slice(1)
    .map((_word, index) => [words.slice(0, index + 1).join(' '), words.slice(index + 1).join(' ')])
    .map((lines) => ({ lines, width: Math.max(...lines.map(widthOf)) }));

  return splits.sort((first, second) => first.width - second.width)[0]?.lines ?? null;
}

/** An item with what placing it takes. */
type Candidate = { item: LabelItem; grid: Grid; cells: Point[] };

/** A name's place, and the box that other names must keep off. */
type Placement = { label: PlacedLabel; box: Box };

/** Finds the best place for a name inside its shape and clear of some boxes, or null if there is none. */
function placeInside(
  { item, grid, cells }: Candidate,
  taken: Box[],
  { width, height, measure }: LabelRequest,
): Placement | null {
  const space: Box = { left: 0, top: 0, right: width, bottom: height };
  for (const { fontSize, lineCount, leastCoverage } of FITS) {
    const widthOf = (text: string): number => measure(text, fontSize, item.isBold);
    const lines = lineCount === 1 ? [item.name] : splitInTwo(item.name, widthOf);
    if (!lines) {
      continue;
    }

    const textWidth = Math.max(...lines.map(widthOf));
    const lettersHeight = ((lineCount - 1) * LINE_HEIGHT + LETTER_HEIGHT) * fontSize;
    const point = cells.find((center) => {
      const box = boxAround(center, textWidth + NAME_GAP, lineCount * LINE_HEIGHT * fontSize);

      return (
        coverageOf(grid, boxAround(center, textWidth, lettersHeight)) >= leastCoverage &&
        box.left >= space.left &&
        box.right <= space.right &&
        !taken.some((other) => isOverlapping(box, other))
      );
    });
    if (point) {
      return {
        label: { key: item.key, lines, fontSize, x: point[0], y: point[1], leader: null },
        box: boxAround(point, textWidth + NAME_GAP, lineCount * LINE_HEIGHT * fontSize),
      };
    }
  }

  return null;
}

/**
 * Moves heights apart, so that each is at least the spacing after the one before, while keeping them as near
 * as they can be to where they were, between a start and an end. Takes them in order. Names that push on each other move as a group.
 */
function spreadOut(heights: number[], spacing: number, [start, end]: [number, number]): number[] {
  const groups: { sum: number; count: number }[] = [];
  heights.forEach((height, index) => {
    // Without the spacing, a group's members all want the same height, which is their average.
    groups.push({ sum: height - index * spacing, count: 1 });
    while (groups.length > 1) {
      const [before, last] = groups.slice(-2);
      if (before.sum / before.count <= last.sum / last.count) {
        break;
      }

      groups.splice(-2, 2, { sum: before.sum + last.sum, count: before.count + last.count });
    }
  });

  const highest = start + spacing / 2;
  const lowest = end - spacing / 2 - (heights.length - 1) * spacing;

  return groups
    .flatMap(({ sum, count }) => Array.from({ length: count }, () => sum / count))
    .map((height, index) => Math.max(highest, Math.min(height, lowest)) + index * spacing);
}

/** Lines up names beside the outline of all the shapes, with a line from each to its shape. */
function placeOutside(
  candidates: Candidate[],
  outline: Grid,
  { width, height, keepClear, measure }: LabelRequest,
): Placement[] {
  /** The left and right edges of the outline between two heights, or its middle where it has none. */
  function edgesBetween(top: number, bottom: number): { left: number; right: number } {
    const columns = Array.from({ length: outline.columns }, (_none, index) => outline.left + index * CELL).filter(
      (left) => coverageOf(outline, { left, right: left + CELL, top, bottom }) > 0,
    );

    return columns.length === 0
      ? { left: outline.center[0], right: outline.center[0] }
      : { left: columns[0], right: columns[columns.length - 1] + CELL };
  }

  const anchored = candidates
    .map((candidate) => {
      const [x, y] = candidate.cells[0] ?? candidate.grid.center;
      const edges = edgesBetween(y - CELL, y + CELL);

      return { item: candidate.item, x, y, isLeft: x - edges.left < edges.right - x };
    })
    .sort((first, second) => first.y - second.y);

  /** Places the names on one side, all of them below a height. */
  function placeSide(isLeft: boolean, start: number): Placement[] {
    const side = anchored.filter((anchor) => anchor.isLeft === isLeft);
    const heights = spreadOut(
      side.map((anchor) => anchor.y),
      OUTSIDE_SPACING,
      [start, height],
    );

    return side.map(({ item, x, y }, index): Placement => {
      const labelY = heights[index];
      const textWidth = measure(item.name, NORMAL_SIZE, item.isBold);
      const edges = edgesBetween(labelY - OUTSIDE_SPACING, labelY + OUTSIDE_SPACING);
      const wanted = isLeft ? edges.left - OUTSIDE_GAP - textWidth / 2 : edges.right + OUTSIDE_GAP + textWidth / 2;
      const labelX = Math.max(textWidth / 2 + NAME_GAP, Math.min(width - textWidth / 2 - NAME_GAP, wanted));
      const lineX = labelX + (isLeft ? 1 : -1) * (textWidth / 2 + LEADER_GAP);

      return {
        label: {
          key: item.key,
          lines: [item.name],
          fontSize: NORMAL_SIZE,
          x: labelX,
          y: labelY,
          leader: { from: [lineX, labelY], to: [x, y] },
        },
        box: boxAround([labelX, labelY], textWidth + NAME_GAP, OUTSIDE_SPACING),
      };
    });
  }

  return [true, false].flatMap((isLeft) => {
    const placements = placeSide(isLeft, 0);
    const covering = keepClear.filter((clear) => placements.some(({ box }) => isOverlapping(box, clear)));

    // Something at the top of the map, such as a button, is in the way, so start below it.
    return covering.length === 0 ? placements : placeSide(isLeft, Math.max(...covering.map((clear) => clear.bottom)));
  });
}

/** Boxes along a line that keep names off it. */
function boxesAlong({ from, to }: Leader): Box[] {
  const steps = Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / LEADER_STEP);

  return Array.from({ length: steps + 1 }, (_none, index) => {
    const fraction = steps === 0 ? 0 : index / steps;

    return boxAround(
      [from[0] + (to[0] - from[0]) * fraction, from[1] + (to[1] - from[1]) * fraction],
      2 * LEADER_CLEARANCE,
      2 * LEADER_CLEARANCE,
    );
  });
}

/** Whether two lines cross. */
function isCrossing(first: Leader, second: Leader): boolean {
  /** Which side of a line a point is on: positive, negative, or 0 if it is on the line. */
  const sideOf = ({ from, to }: Leader, [x, y]: Point): number =>
    (to[0] - from[0]) * (y - from[1]) - (to[1] - from[1]) * (x - from[0]);

  return (
    sideOf(first, second.from) * sideOf(first, second.to) < 0 &&
    sideOf(second, first.from) * sideOf(second, first.to) < 0
  );
}

/** Whether names beside the map are clear of each other's lines, of the shapes, and of some boxes. */
function isTidy(outside: Placement[], outline: Grid, taken: Box[]): boolean {
  return outside.every(({ label, box }, index) => {
    const leaderBoxes = label.leader ? boxesAlong(label.leader) : [];

    return (
      coverageOf(outline, box) === 0 &&
      ![box, ...leaderBoxes].some((own) => taken.some((other) => isOverlapping(own, other))) &&
      outside.every(
        (other, otherIndex) =>
          otherIndex === index ||
          (!isOverlapping(box, other.box) &&
            !leaderBoxes.some((own) => isOverlapping(own, other.box)) &&
            !(label.leader && other.label.leader && isCrossing(label.leader, other.label.leader))),
      )
    );
  });
}

function lengthOf({ from, to }: Leader): number {
  return Math.hypot(to[0] - from[0], to[1] - from[1]);
}

/**
 * Adds names that need not show to those beside the map, the ones with the shortest lines first, leaving out
 * each that would make a line too long or touch another name.
 */
function addOptionalOutside(
  required: Candidate[],
  optional: Candidate[],
  outline: Grid,
  taken: Box[],
  request: LabelRequest,
): Placement[] {
  const nearestFirst = optional
    .map((candidate) => {
      const [{ label }] = placeOutside([candidate], outline, request);

      return { candidate, length: label.leader ? lengthOf(label.leader) : 0 };
    })
    .filter(({ length }) => length <= LONGEST_OPTIONAL_LEADER)
    .sort((first, second) => first.length - second.length);
  const requiredKeys = new Set(required.map(({ item }) => item.key));
  let accepted = required;
  let placements = placeOutside(required, outline, request);
  for (const { candidate } of nearestFirst) {
    const trial = placeOutside([...accepted, candidate], outline, request);
    const areLinesShort = trial.every(
      ({ label }) => requiredKeys.has(label.key) || !label.leader || lengthOf(label.leader) <= LONGEST_OPTIONAL_LEADER,
    );
    if (areLinesShort && isTidy(trial, outline, taken)) {
      accepted = [...accepted, candidate];
      placements = trial;
    }
  }

  return placements;
}

/**
 * Places names on the map. A name goes inside its shape if it fits there without touching another, and
 * otherwise beside the map if it must show, or if there is room. Any other name is left out.
 */
export function placeLabels(request: LabelRequest): PlacedLabel[] {
  const { items, keepClear } = request;
  if (items.length === 0) {
    return [];
  }

  const candidates = items.map((item): Candidate => {
    const grid = gridOf(item.towns);

    return { item, grid, cells: cellsNearest(grid, grid.center) };
  });
  const outline = gridOf(items.flatMap((item) => item.towns));
  const outsideKeys = new Set<string>();

  // A line to a name beside the map can take the room of a name inside it, which then has to move beside the
  // map too. So try again until every name that must show has a place. Each try moves at least one name.
  for (;;) {
    const required = candidates.filter(({ item }) => outsideKeys.has(item.key));
    const outside = placeOutside(required, outline, request);
    const taken = [
      ...keepClear,
      ...outside.flatMap(({ box, label }) => [box, ...(label.leader ? boxesAlong(label.leader) : [])]),
    ];
    const inside: Placement[] = [];
    const unplaced: Candidate[] = [];
    let hasMoved = false;
    for (const candidate of candidates) {
      if (outsideKeys.has(candidate.item.key)) {
        continue;
      }

      const placement = placeInside(candidate, taken, request);
      if (placement) {
        taken.push(placement.box);
        inside.push(placement);
      } else if (candidate.item.mustShow) {
        outsideKeys.add(candidate.item.key);
        hasMoved = true;
      } else {
        unplaced.push(candidate);
      }
    }

    if (!hasMoved) {
      const insideBoxes = [...keepClear, ...inside.map(({ box }) => box)];

      return [...inside, ...addOptionalOutside(required, unplaced, outline, insideBoxes, request)].map(
        ({ label }) => label,
      );
    }
  }
}
