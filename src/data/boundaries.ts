/**
 * The map of every New Jersey municipality that the town chooser draws. `scripts/build-boundaries.ts` makes
 * it from the Census Bureau's boundary file, and the chooser downloads it when it first opens.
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

  /** The point inside it that is farthest from its edges, where its name fits best, and that distance. */
  middle: { x: number; y: number; room: number };
};

export type TownMap = {
  /** The map's size, in the units that the shapes use. */
  width: number;
  height: number;
  shapes: TownShape[];

  /** The borders between counties and around the state, as an SVG path. */
  countyBorders: string;
};

const townMapSchema = z.object({
  width: z.number().positive(),
  height: z.number().positive(),
  shapes: z.array(
    z.object({
      stateCode: z.string(),
      path: z.string(),
      bounds: z.tuple([z.number(), z.number(), z.number(), z.number()]),
      middle: z.object({ x: z.number(), y: z.number(), room: z.number() }),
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
