import { describe, expect, it } from 'vitest';

import { DEFAULT_COST_VIEW, type CostView } from '../src/costView.ts';
import { TOWNS } from '../src/data/towns.ts';
import { formatRemembered, parseRemembered } from '../src/rememberedTowns.ts';
import { isAlwaysHome, townAddressFrom, townAddressOf } from '../src/siteAddress.ts';
import { nearbyKeys, withFocal } from '../src/townSelection.ts';

const METUCHEN = TOWNS.find((town) => town.key === 'metuchen')!;
const SELECTION = { focal: METUCHEN, comparedKeys: ['edison', 'princeton'] };

/** The query part of an address. */
function queryOf(address: string): string {
  return address.slice(address.indexOf('?'));
}

describe('the address of a page about a town', () => {
  it('reads back as the same towns and page', () => {
    for (const view of ['overview', 'numbers'] as const) {
      const address = { selection: SELECTION, view, costView: DEFAULT_COST_VIEW };
      expect(townAddressFrom(queryOf(townAddressOf(address)))).toEqual(address);
    }

    const alone = { focal: METUCHEN, comparedKeys: [] };
    expect(
      townAddressFrom(queryOf(townAddressOf({ selection: alone, view: 'overview', costView: DEFAULT_COST_VIEW })))
        ?.selection,
    ).toEqual(alone);
  });

  it('compares nearby towns if it names none', () => {
    expect(townAddressFrom('?town=metuchen')?.selection.comparedKeys).toEqual(nearbyKeys(METUCHEN));
  });

  it('leaves out towns that the site does not have, and the focal town itself', () => {
    expect(townAddressFrom('?town=metuchen&compare=edison,atlantis,metuchen,edison')?.selection.comparedKeys).toEqual([
      'edison',
    ]);
  });

  it('names no town at the root, or for a town that the site does not have', () => {
    expect(townAddressFrom('')).toBeNull();
    expect(townAddressFrom('?town=atlantis')).toBeNull();
  });

  it('names the choices about the cost of services that are not the default', () => {
    const queryWith = (costView: CostView): string =>
      queryOf(townAddressOf({ selection: SELECTION, view: 'overview', costView }));

    expect(queryWith(DEFAULT_COST_VIEW)).toBe('?town=metuchen&compare=edison,princeton');

    const schools: CostView = { scope: 'schools', split: 'use', measure: 'student' };
    expect(queryWith(schools)).toBe(
      '?town=metuchen&compare=edison,princeton&services=schools&split=use&measure=student',
    );
    expect(townAddressFrom(queryWith(schools))?.costView).toEqual(schools);
  });

  it('names no cost per student for services other than schools, which have none', () => {
    const query = townAddressOf({
      selection: SELECTION,
      view: 'overview',
      costView: { scope: 'town', split: 'payer', measure: 'student' },
    });

    expect(query).toContain('&services=town');
    expect(query).not.toContain('measure');
  });

  it('shows the default for a choice that it does not know', () => {
    expect(townAddressFrom('?town=metuchen&services=roads&split=use&measure=1')?.costView).toEqual({
      ...DEFAULT_COST_VIEW,
      split: 'use',
    });
  });

  it('knows the path that always opens the home page', () => {
    expect(['/about', '/about/', '/', '/aboutness'].map(isAlwaysHome)).toEqual([true, true, false, false]);
  });
});

describe('the remembered towns', () => {
  it('read back as they were stored', () => {
    const remembered = { selection: SELECTION, isAtHome: true };

    expect(parseRemembered(formatRemembered(remembered))).toEqual(remembered);
  });

  it('are ignored if they are missing, damaged, or name a town that the site does not have', () => {
    const unknown = JSON.stringify({ focal: 'atlantis', compared: [], isAtHome: false });

    expect([null, '', '{', '[]', unknown].map(parseRemembered)).toEqual([null, null, null, null, null]);
  });
});

describe('the first town that the reader chooses', () => {
  it('is compared with the towns nearest to it', () => {
    expect(withFocal(null, METUCHEN)).toEqual({ focal: METUCHEN, comparedKeys: nearbyKeys(METUCHEN) });
  });
});
