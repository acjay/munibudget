/**
 * The towns that the reader chose: the focal town, which the pages are about, and the towns it is compared with. These
 * functions work out a new selection from an old one, without changing it.
 */

import { nearestTowns } from './data/nearestTowns.ts';
import type { TownFacts } from './data/townFacts.ts';
import { TOWNS } from './data/towns.ts';
import { DEFAULT_COMPARED_TOWNS, MAX_COMPARED_TOWNS } from './metrics/metricContext.ts';

/** A focal town, and the keys of the towns it is compared with, at most `MAX_COMPARED_TOWNS`. */
export type TownSelection = {
  focal: TownFacts;
  comparedKeys: string[];
};

/** The keys of the towns nearest to a town, in any county: what it is compared with until the reader chooses others. */
export function nearbyKeys(focal: TownFacts): string[] {
  return nearestTowns(focal, TOWNS, DEFAULT_COMPARED_TOWNS).map((town) => town.key);
}

/** Whether a selection compares the focal town with the towns nearest to it, and no others. */
export function isComparedWithNearby({ focal, comparedKeys }: TownSelection): boolean {
  return [...comparedKeys].sort().join() === nearbyKeys(focal).sort().join();
}

/**
 * The compared towns among some keys, such as those in an address: only towns that the site has, without the focal town,
 * and at most `MAX_COMPARED_TOWNS`.
 */
export function knownComparedKeys(focal: TownFacts, keys: string[]): string[] {
  const others = new Set(TOWNS.filter((town) => town.key !== focal.key).map((town) => town.key));

  return [...new Set(keys)].filter((key) => others.has(key)).slice(0, MAX_COMPARED_TOWNS);
}

/** The towns among a selection's compared keys that the site has, in the same order. */
export function comparedTowns(comparedKeys: string[]): TownFacts[] {
  return comparedKeys
    .map((key) => TOWNS.find((town) => town.key === key))
    .filter((town): town is TownFacts => town !== undefined);
}

/**
 * The selection after the reader chooses a town to view. The first town is compared with those nearest to it. After that
 * the comparison stays as it is, and a compared town that becomes the focal town swaps places with the old one.
 */
export function withFocal(current: TownSelection | null, newFocal: TownFacts): TownSelection {
  if (!current) {
    return { focal: newFocal, comparedKeys: nearbyKeys(newFocal) };
  }

  return {
    focal: newFocal,
    comparedKeys: current.comparedKeys.map((key) => (key === newFocal.key ? current.focal.key : key)),
  };
}

/** The compared towns' keys after the reader adds a town or removes it. A town is not added once there are too many. */
export function withToggled(comparedKeys: string[], key: string): string[] {
  if (comparedKeys.includes(key)) {
    return comparedKeys.filter((comparedKey) => comparedKey !== key);
  }

  return comparedKeys.length < MAX_COMPARED_TOWNS ? [...comparedKeys, key] : comparedKeys;
}
