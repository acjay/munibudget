/** The towns that the site has figures for, from the data built into it. */

import { parseTowns, type TownFacts } from './townFacts.ts';
import townsJson from './towns.json';

/** Every town collected so far, checked when the page loads, sorted by name. */
export const TOWNS: TownFacts[] = parseTowns(townsJson);
