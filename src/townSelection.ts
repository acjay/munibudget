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
 * The selection after the reader views another town. The comparison stays as it is, and a compared town that becomes
 * the focal town swaps places with the old one.
 */
export function withFocal({ focal, comparedKeys }: TownSelection, newFocal: TownFacts): TownSelection {
  return {
    focal: newFocal,
    comparedKeys: comparedKeys.map((key) => (key === newFocal.key ? focal.key : key)),
  };
}

/** The compared towns' keys after the reader adds a town or removes it. A town is not added once there are too many. */
export function withToggled(comparedKeys: string[], key: string): string[] {
  if (comparedKeys.includes(key)) {
    return comparedKeys.filter((comparedKey) => comparedKey !== key);
  }

  return comparedKeys.length < MAX_COMPARED_TOWNS ? [...comparedKeys, key] : comparedKeys;
}
