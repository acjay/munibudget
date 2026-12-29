/**
 * The map of every New Jersey municipality, which the town chooser and the overview draw. `scripts/build-boundaries.ts` makes
 * it from the Census Bureau's boundary file. It is large, so the page downloads it only once something needs it (see
 * `useTownMap`).
 *
 * - `parseTownMap` checks the built file.
 * - `boundsOfTowns` gives the box around some towns, to zoom to them.
 */

import { z } from 'zod';

/** A box on the map: its left, top, right and bottom edges, in map units. */
export type Bounds = [number, number, number, number];

/** One municipality's shape. */
export type TownShape = {
  stateCode: string;

  /** Its outline, as an SVG path. */
  path: string;
  bounds: Bounds;
};

export type TownMap = {
  /** The map's size, in the units that the shapes use. */
  width: number;
  height: number;

  /** How many of those units make a mile, across or down. */
  unitsPerMile: number;
  shapes: TownShape[];

  /** The borders between counties and around the state, as an SVG path. */
  countyBorders: string;
};

const townMapSchema = z.object({
  width: z.number().positive(),
  height: z.number().positive(),
  unitsPerMile: z.number().positive(),
  shapes: z.array(
    z.object({
      stateCode: z.string(),
      path: z.string(),
      bounds: z.tuple([z.number(), z.number(), z.number(), z.number()]),
    }),
  ),
  countyBorders: z.string(),
}) satisfies z.ZodType<TownMap>;

/** Checks the built map. Throws a Zod error naming each field that is missing or of the wrong type. */
export function parseTownMap(json: unknown): TownMap {
  return townMapSchema.parse(json);
}

/** The smallest box around some shapes. With no shapes, the box around the whole map. */
export function boundsOfTowns(map: TownMap, shapes: TownShape[]): Bounds {
  if (shapes.length === 0) {
    return [0, 0, map.width, map.height];
  }

  return [
    Math.min(...shapes.map(({ bounds }) => bounds[0])),
    Math.min(...shapes.map(({ bounds }) => bounds[1])),
    Math.max(...shapes.map(({ bounds }) => bounds[2])),
    Math.max(...shapes.map(({ bounds }) => bounds[3])),
  ];
}
