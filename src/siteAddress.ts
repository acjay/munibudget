/**
 * The site's addresses. The home page is at `/`. A page about a town names the town, the towns it is compared with, and
 * the page in the query (`/?town=metuchen&compare=edison,woodbridge&view=numbers`), so a link opens the same view. The
 * overview's address also names what the reader chose in its section on the cost of services (see `costView.ts`).
 */

import { z } from 'zod';

import { costViewFrom, costViewQuery, type CostView } from './costView.ts';
import { DISCLAIMER_ID } from './disclaimer.ts';
import type { TownFacts } from './data/townFacts.ts';
import { TOWNS } from './data/towns.ts';
import { knownComparedKeys, nearbyKeys, type TownSelection } from './townSelection.ts';

/** The query parameter that names the chosen town. */
const TOWN_PARAMETER = 'town';

/** The query parameter that names the compared towns, separated by commas. */
const COMPARE_PARAMETER = 'compare';

/** The query parameter that names the page about the town. */
const VIEW_PARAMETER = 'view';

/** The home page's address. */
export const HOME_ADDRESS = '/';

/**
 * An address that always opens the home page, even in a new tab, where `HOME_ADDRESS` opens the towns that the reader
 * chose before (see `rememberedTowns.ts`).
 */
export const ALWAYS_HOME_ADDRESS = '/about';

/** The address of the disclaimer, which is on the home page. */
export const DISCLAIMER_ADDRESS = `${ALWAYS_HOME_ADDRESS}#${DISCLAIMER_ID}`;

/** The pages about a town. The address names only the numbers page, since a town opens on the overview. */
export type TownView = 'overview' | 'numbers';

/** The towns, the page about them, and the view of their costs that an address names. */
export type TownAddress = {
  selection: TownSelection;
  view: TownView;

  /** What the overview's section on the cost of services shows. The numbers page keeps it for a return to the overview. */
  costView: CostView;
};

/** The compare parameter, read as a list of town keys. */
const compareParameterSchema = z
  .string()
  .transform((value) => value.split(',').filter((key) => key.length > 0))
  .pipe(z.array(z.string()));

/** The towns an address names for comparison. With no compare parameter, the nearest towns. */
function comparedFrom(parameters: URLSearchParams, focal: TownFacts): string[] {
  const parameter = parameters.get(COMPARE_PARAMETER);
  if (parameter === null) {
    return nearbyKeys(focal);
  }

  const parsed = compareParameterSchema.safeParse(parameter);

  return knownComparedKeys(focal, parsed.success ? parsed.data : []);
}

/** The towns and page that an address's query names, or null if it names no town, or one that the site does not have. */
export function townAddressFrom(query: string): TownAddress | null {
  const parameters = new URLSearchParams(query);
  const focal = TOWNS.find((town) => town.key === parameters.get(TOWN_PARAMETER));
  if (!focal) {
    return null;
  }

  return {
    selection: { focal, comparedKeys: comparedFrom(parameters, focal) },
    view: parameters.get(VIEW_PARAMETER) === 'numbers' ? 'numbers' : 'overview',
    costView: costViewFrom(parameters),
  };
}

/** Whether a path is the one that always opens the home page. */
export function isAlwaysHome(path: string): boolean {
  return path.replace(/\/$/, '') === ALWAYS_HOME_ADDRESS;
}

/** The address of a page about a town, with the towns it is compared with, and what the overview shows of their costs. */
export function townAddressOf({ selection: { focal, comparedKeys }, view, costView }: TownAddress): string {
  // Commas are allowed in a query, and are easier to read than their escapes.
  const compared = comparedKeys.map(encodeURIComponent).join(',');
  const query = `${TOWN_PARAMETER}=${encodeURIComponent(focal.key)}&${COMPARE_PARAMETER}=${compared}`;

  return `${HOME_ADDRESS}?${query}${view === 'overview' ? costViewQuery(costView) : `&${VIEW_PARAMETER}=${view}`}`;
}
