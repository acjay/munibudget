/**
 * Draws the state's municipalities for the town chooser's map: turns the data repository's boundaries, in
 * longitude and latitude, into SVG paths small enough to download with the page.
 *
 * `buildTownMap` takes the parsed GeoJSON and every municipality, and throws if a municipality has no shape,
 * or a shape no municipality.
 *
 * ## Method
 *
 * - **Projection:** the state is small enough to draw longitude and latitude on a plain grid, with longitude
 *   narrowed to suit the state's middle. Shapes are off by less than 2% at its ends.
 * - **Simplifying:** the shapes become a topology first, in which neighbors share one copy of their border.
 *   Dropping points from that copy keeps the borders together, without gaps or overlaps.
 */

import type { FeatureCollection, MultiPolygon, Polygon, Position } from 'geojson';
import { feature, mesh } from 'topojson-client';
import { topology } from 'topojson-server';
import { presimplify, simplify } from 'topojson-simplify';
import type { GeometryCollection, Topology } from 'topojson-specification';
import { z } from 'zod';

import type { TownMap, TownShape } from '../src/data/boundaries.ts';
import type { Municipality } from '../src/data/municipalityDirectory.ts';

/** The latitude in degrees, near the state's middle, at which the map's proportions are exact. */
const MIDDLE_LATITUDE = 40.1;

/** The map's height in its own units, each about 27 meters. */
const MAP_HEIGHT = 10_000;

/** The least area, in square map units, that a point's corner must cover to be kept: about 0.04 square kilometers. */
const LEAST_CORNER_AREA = 60;

const positionSchema = z.tuple([z.number(), z.number()]);
const ringsSchema = z.array(z.array(positionSchema).min(4)).min(1);

/** The data repository's boundaries: one shape for each municipality. */
const boundariesSchema = z.object({
  type: z.literal('FeatureCollection'),
  features: z.array(
    z.object({
      type: z.literal('Feature'),
      properties: z.object({ muni_code: z.string() }),
      geometry: z.discriminatedUnion('type', [
        z.object({ type: z.literal('Polygon'), coordinates: ringsSchema }),
        z.object({ type: z.literal('MultiPolygon'), coordinates: z.array(ringsSchema).min(1) }),
      ]),
    }),
  ),
});

type ShapeProperties = { muni_code: string };
type Shape = Polygon | MultiPolygon;

/** A shape's polygons, each a list of rings. */
function polygonsOf(shape: Shape): Position[][][] {
  return shape.type === 'Polygon' ? [shape.coordinates] : shape.coordinates;
}

/** A line of points as an SVG path, in steps from each point to the next, which takes fewer digits. */
function linePath(points: Position[], isClosed: boolean): string {
  const [start, ...rest] = isClosed ? points.slice(0, -1) : points;
  let [previousX, previousY] = start;
  const steps = rest.map(([x, y]) => {
    const step = `${x - previousX} ${y - previousY}`;
    [previousX, previousY] = [x, y];

    return step;
  });

  return `M${start[0]} ${start[1]}l${steps.join(' ')}${isClosed ? 'z' : ''}`;
}

/** The smallest box around some points, as its left, top, right and bottom edges. */
function boundsOf(points: Position[]): TownShape['bounds'] {
  const horizontal = points.map(([x]) => x);
  const vertical = points.map(([, y]) => y);

  return [Math.min(...horizontal), Math.min(...vertical), Math.max(...horizontal), Math.max(...vertical)];
}

/** The length of a degree of latitude at New Jersey's latitude, in miles. */
const MILES_PER_DEGREE = 69;

export function buildTownMap(json: unknown, municipalities: Municipality[]): TownMap {
  const boundaries = boundariesSchema.parse(json);
  const countyByCode = new Map(municipalities.map(({ stateCode, county }) => [stateCode, county]));
  const codes = new Set(boundaries.features.map(({ properties }) => properties.muni_code));
  const unmatched = [
    ...municipalities.map(({ stateCode }) => stateCode).filter((code) => !codes.has(code)),
    ...[...codes].filter((code) => !countyByCode.has(code)),
  ];
  if (unmatched.length > 0 || codes.size !== boundaries.features.length) {
    throw new Error(
      `The boundaries and the municipalities do not match: ${unmatched.join(', ') || 'one is repeated'}.`,
    );
  }

  // Draw the shapes on the map's grid, whose y axis points down.
  const narrowing = Math.cos((MIDDLE_LATITUDE * Math.PI) / 180);
  const flat = ([longitude, latitude]: Position): Position => [longitude * narrowing, -latitude];
  const [left, top, right, bottom] = boundsOf(
    boundaries.features.flatMap(({ geometry }) => polygonsOf(geometry).flat(2).map(flat)),
  );
  const scale = MAP_HEIGHT / (bottom - top);
  const place = (position: Position): Position => {
    const [x, y] = flat(position);

    return [Math.round((x - left) * scale), Math.round((y - top) * scale)];
  };
  const placed: FeatureCollection<MultiPolygon, ShapeProperties> = {
    type: 'FeatureCollection',
    features: boundaries.features.map(({ properties, geometry }) => ({
      type: 'Feature',
      properties,
      geometry: {
        type: 'MultiPolygon',
        coordinates: polygonsOf(geometry).map((rings) => rings.map((ring) => ring.map(place))),
      },
    })),
  };

  const detailed = topology({ towns: placed }) as Topology<{ towns: GeometryCollection<ShapeProperties> }>;
  const simple = simplify(presimplify(detailed), LEAST_CORNER_AREA);
  const shapes = feature(simple, simple.objects.towns).features.map(({ properties, geometry }) => {
    const polygons = polygonsOf(geometry as Shape);

    return {
      stateCode: properties.muni_code,
      path: polygons
        .flat()
        .map((ring) => linePath(ring, true))
        .join(''),
      bounds: boundsOf(polygons.flat(2)),
    };
  });

  // The lines between counties, and around the state.
  const countyOf = (geometry: unknown): string | undefined =>
    countyByCode.get((geometry as { properties: ShapeProperties }).properties.muni_code);
  const countyBorders = mesh(
    simple,
    simple.objects.towns,
    (first, second) => first === second || countyOf(first) !== countyOf(second),
  );

  return {
    width: Math.ceil((right - left) * scale),
    height: MAP_HEIGHT,
    unitsPerMile: scale / MILES_PER_DEGREE,
    shapes: shapes.sort((first, second) => first.stateCode.localeCompare(second.stateCode)),
    countyBorders: countyBorders.coordinates.map((line) => linePath(line, false)).join(''),
  };
}
