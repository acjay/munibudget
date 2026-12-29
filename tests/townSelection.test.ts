import { describe, expect, it } from 'vitest';

import type { TownFacts } from '../src/data/townFacts.ts';
import { TOWNS } from '../src/data/towns.ts';
import { MAX_COMPARED_TOWNS } from '../src/metrics/metricContext.ts';
import { isComparedWithNearby, nearbyKeys, withFocal, withToggled } from '../src/townSelection.ts';

/** The town with a key, which must be in the site's data. */
function town(key: string): TownFacts {
  return TOWNS.find((candidate) => candidate.key === key)!;
}

describe('a selection of towns', () => {
  it('keeps the comparison when the reader views another town, even if it is the default one', () => {
    const selection = { focal: town('metuchen'), comparedKeys: nearbyKeys(town('metuchen')) };
    const next = withFocal(selection, town('princeton'));

    expect(next.focal.key).toBe('princeton');
    expect(next.comparedKeys).toEqual(selection.comparedKeys);
  });

  it('swaps a compared town that becomes the focal town with the old one', () => {
    const next = withFocal({ focal: town('metuchen'), comparedKeys: ['princeton', 'edison'] }, town('edison'));

    expect(next.focal.key).toBe('edison');
    expect(next.comparedKeys).toEqual(['princeton', 'metuchen']);
  });

  it('knows whether it compares nearby towns, in any order', () => {
    const focal = town('metuchen');

    expect(isComparedWithNearby({ focal, comparedKeys: nearbyKeys(focal).reverse() })).toBe(true);
    expect(isComparedWithNearby({ focal, comparedKeys: ['princeton'] })).toBe(false);
  });

  it('finds nearby towns in other counties too', () => {
    const hasNeighborElsewhere = TOWNS.some((focal) =>
      nearbyKeys(focal).some((key) => town(key).county !== focal.county),
    );

    expect(hasNeighborElsewhere).toBe(true);
  });

  it('adds and removes compared towns, up to the most at once', () => {
    const full = TOWNS.slice(0, MAX_COMPARED_TOWNS).map(({ key }) => key);

    expect(withToggled(['edison'], 'princeton')).toEqual(['edison', 'princeton']);
    expect(withToggled(['edison', 'princeton'], 'edison')).toEqual(['princeton']);
    expect(withToggled(full, TOWNS[MAX_COMPARED_TOWNS].key)).toEqual(full);
  });
});
