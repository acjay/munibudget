/**
 * The dots that fill a town's shape to show how many people live there and how close together: each stands for the same
 * number of residents, spread evenly.
 *
 * - `residentsPerDot` chooses how many residents a dot stands for.
 * - `placeDots` spreads a number of dots over a shape.
 */

import type { Point } from '../sections/mapLabels.ts';

/** The numbers of residents that a dot can stand for, smallest first. */
const DOT_VALUES = [50, 100, 250, 500, 1000, 2500, 5000, 10000];

/** The least distance between dots, in pixels, at which they still look separate. */
const LEAST_SPACING = 4.5;

/** How many distances between dots to try on each side of the first guess, and how much each differs from the last. */
const SPACING_TRIES = 40;
const SPACING_STEP = 0.01;

/** Where the grid of dots starts, as fractions of the distance between them. */
const GRID_STARTS = [0.5, 0.2, 0.8, 0.35];

/** The area that a shape's rings enclose, less any holes, in square map units. */
export function areaOfRings(rings: Point[][]): number {
  // The rings of holes turn the other way, so their areas subtract.
  const signedArea = rings.reduce(
    (total, ring) =>
      ring.reduce((sum, [x, y], index) => {
        const [nextX, nextY] = ring[(index + 1) % ring.length];

        return sum + (x * nextY - nextX * y) / 2;
      }, total),
    0,
  );

  return Math.abs(signedArea);
}

/**
 * The number of residents that each dot stands for: the smallest that keeps the dots apart in the densest town. Takes
 * each town's population and its shape's area in square pixels.
 */
export function residentsPerDot(towns: { population: number; area: number }[]): number {
  const isLegible = (value: number): boolean =>
    towns.every(({ population, area }) => Math.sqrt((area * value) / population) >= LEAST_SPACING);

  return DOT_VALUES.find(isLegible) ?? DOT_VALUES[DOT_VALUES.length - 1];
}

/** Whether a point is inside a shape: a line from it to the right crosses the rings an odd number of times. */
function isInside([x, y]: Point, rings: Point[][]): boolean {
  let isOdd = false;
  for (const ring of rings) {
    ring.forEach(([startX, startY], index) => {
      const [endX, endY] = ring[(index + 1) % ring.length];
      if (startY > y !== endY > y && x < startX + ((y - startY) / (endY - startY)) * (endX - startX)) {
        isOdd = !isOdd;
      }
    });
  }

  return isOdd;
}

/**
 * The places of `count` dots on an even grid inside a shape. It tries slightly different grids until one has exactly
 * that many dots in the shape, and settles for the nearest number if none does.
 */
export function placeDots(rings: Point[][], count: number): Point[] {
  const corners = rings.flat();
  const left = Math.min(...corners.map(([x]) => x));
  const right = Math.max(...corners.map(([x]) => x));
  const top = Math.min(...corners.map(([, y]) => y));
  const bottom = Math.max(...corners.map(([, y]) => y));
  const evenSpacing = Math.sqrt(areaOfRings(rings) / count);
  let best: Point[] = [];

  for (let attempt = 0; attempt <= SPACING_TRIES * 2; attempt += 1) {
    // The tries go outward from the even spacing: a little wider, a little narrower, wider again.
    const change = Math.ceil(attempt / 2) * (attempt % 2 === 0 ? -1 : 1) * SPACING_STEP;
    const spacing = evenSpacing * (1 + change);

    for (const start of GRID_STARTS) {
      const dots: Point[] = [];
      for (let y = top + spacing * start; y < bottom; y += spacing) {
        for (let x = left + spacing * start; x < right; x += spacing) {
          if (isInside([x, y], rings)) {
            dots.push([x, y]);
          }
        }
      }

      if (dots.length === count) {
        return dots;
      }

      if (Math.abs(dots.length - count) < Math.abs(best.length - count) || best.length === 0) {
        best = dots;
      }
    }
  }

  return best;
}
