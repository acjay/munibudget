/**
 * The list of what to name on the town chooser's map: `itemsToName` gives each county or town with its name
 * and its shape in pixels, for `placeLabels` in `mapLabels.ts` to place.
 */

import type { TownMap, TownShape } from '../data/boundaries.ts';
import { shortName, type Municipality } from '../data/municipalityDirectory.ts';
import type { TownFacts } from '../data/townFacts.ts';
import { ringsOfPath, type LabelItem, type Point } from './mapLabels.ts';

/** How the map's units become pixels: multiplied by the scale, then moved by the offsets. */
export type Placing = { scale: number; offsetX: number; offsetY: number };

export type NamedPlaces = {
  map: TownMap;
  directory: Municipality[];

  /** The towns the site has data for. */
  towns: TownFacts[];

  /** The town being viewed, or null before the reader chooses one. */
  focal: TownFacts | null;
  compared: TownFacts[];

  /** The county whose towns to name, or null to name the counties. */
  county: string | null;
};

/**
 * What to name on the map, the names that matter most first: every county, or the towns in the county, of
 * which the ones that the reader chose must show.
 */
export function itemsToName(
  { map, directory, towns, focal, compared, county }: NamedPlaces,
  { scale, offsetX, offsetY }: Placing,
): LabelItem[] {
  const shapeByCode = new Map(map.shapes.map((shape) => [shape.stateCode, shape]));
  const inPixels = ({ path }: TownShape): Point[][] =>
    ringsOfPath(path).map((ring) => ring.map(([x, y]): Point => [x * scale + offsetX, y * scale + offsetY]));
  const placesByCounty = new Map<string, { municipality: Municipality; shape: TownShape }[]>();
  for (const municipality of directory) {
    const shape = shapeByCode.get(municipality.stateCode);
    if (shape) {
      const others = placesByCounty.get(municipality.county) ?? [];
      placesByCounty.set(municipality.county, [...others, { municipality, shape }]);
    }
  }

  if (county === null) {
    return [...placesByCounty].map(([name, countyPlaces]) => ({
      // A tap on a name beside the map is a tap on one of the county's towns, which opens the county.
      key: countyPlaces[0].municipality.stateCode,
      name,
      isBold: false,
      mustShow: true,
      towns: countyPlaces.map(({ shape }) => inPixels(shape)),
    }));
  }

  const comparedCodes = new Set(compared.map((town) => town.stateCode));
  const availableCodes = new Set(towns.map((town) => town.stateCode));

  /** A town's place in the order: the viewed town, those compared, the others with data, then the rest. */
  function rankOf(code: string): number {
    if (code === focal?.stateCode) {
      return 0;
    }

    if (comparedCodes.has(code)) {
      return 1;
    }

    return availableCodes.has(code) ? 2 : 3;
  }

  const places = placesByCounty.get(county) ?? [];
  const withoutCity = (municipality: Municipality): string => shortName(municipality).replace(/ City$/, '');
  const plainNames = places.map(({ municipality }) => withoutCity(municipality));

  /**
   * A town's short name, or its full name if another town in the county differs only in its type, such as
   * Freehold Borough and Freehold Township, or Bordentown City and Bordentown Township.
   */
  function nameOf(municipality: Municipality): string {
    const isShared = plainNames.filter((name) => name === withoutCity(municipality)).length > 1;

    return isShared ? municipality.name : shortName(municipality);
  }

  return places
    .map(({ municipality, shape }) => ({ municipality, shape, rank: rankOf(municipality.stateCode) }))
    .sort((first, second) => first.rank - second.rank)
    .map(({ municipality, shape, rank }) => ({
      key: municipality.stateCode,
      name: nameOf(municipality),
      isBold: rank === 0,
      mustShow: rank <= 1,
      towns: [inPixels(shape)],
    }));
}
