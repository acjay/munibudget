/**
 * The directory of every New Jersey municipality, which the town chooser lists: each one's state
 * code, name and county, whether or not the site has its finances yet.
 *
 * `scripts/build-data.ts` builds it, with `directoryFromSnapshot` (see `src/data/snapshot.ts`).
 *
 * - `parseDirectory` checks the built file when the page loads.
 * - `searchDirectory` finds the municipalities that match a search and a county, grouped by county.
 */

import { z } from 'zod';

/** One municipality, e.g. `{ stateCode: '1210', name: 'Metuchen Borough', county: 'Middlesex' }`. */
export type Municipality = {
  /** The four-digit code the state uses, whose first two digits stand for the county. */
  stateCode: string;

  /** The name with its type of municipality, which tells apart namesakes such as Chester Borough and Chester Township. */
  name: string;

  /** The county's name without the word "County". */
  county: string;
};

/** The municipalities of one county, sorted by name. */
export type CountyGroup = { county: string; municipalities: Municipality[] };

const directorySchema = z.array(
  z.object({ stateCode: z.string(), name: z.string(), county: z.string() }) satisfies z.ZodType<Municipality>,
);

/** Checks the built directory file. Throws a Zod error naming each field that is missing or of the wrong type. */
export function parseDirectory(json: unknown): Municipality[] {
  return directorySchema.parse(json);
}

/** The types of municipality that a name can end with. */
const MUNICIPALITY_TYPES = new Set(['borough', 'city', 'town', 'township', 'village']);

/**
 * A municipality's name without its type, e.g. "Metuchen", for where there is little room, as on the map.
 * A city keeps it, because it is part of what some are called, e.g. "Jersey City".
 */
export function shortName({ name }: Municipality): string {
  const lastSpace = name.lastIndexOf(' ');
  const type = name.slice(lastSpace + 1).toLowerCase();

  return MUNICIPALITY_TYPES.has(type) && type !== 'city' ? name.slice(0, lastSpace) : name;
}

/** Text as lowercase words without punctuation, with "Mt" written out, e.g. "Ho-Ho-Kus" as "ho", "ho", "kus". */
function searchWords(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 0)
    .map((word) => (word === 'mt' ? 'mount' : word));
}

/**
 * Whether a municipality's name matches a search. It does if the search is the start of the name, with
 * or without its spaces and hyphens ("hohokus"), or the start of any later word of it ("plainfield"
 * finds South Plainfield). The type of municipality counts only in the first case, so that "bor" finds
 * Bordentown and not every borough.
 */
function matchesSearch(name: string, query: string): boolean {
  const queryWords = searchWords(query);
  const nameWords = searchWords(name);
  if (nameWords.join('').startsWith(queryWords.join(''))) {
    return true;
  }

  const placeWords = MUNICIPALITY_TYPES.has(nameWords[nameWords.length - 1] ?? '') ? nameWords.slice(0, -1) : nameWords;

  return ` ${placeWords.join(' ')}`.includes(` ${queryWords.join(' ')}`);
}

/**
 * The municipalities that match a search, grouped by county in the directory's order. An empty search
 * matches all of them, and a null county means every county. Counties with no match are left out.
 */
export function searchDirectory(directory: Municipality[], query: string, county: string | null): CountyGroup[] {
  const groups = new Map<string, Municipality[]>();
  for (const municipality of directory) {
    if ((county !== null && municipality.county !== county) || !matchesSearch(municipality.name, query)) {
      continue;
    }

    groups.set(municipality.county, [...(groups.get(municipality.county) ?? []), municipality]);
  }

  return [...groups].map(([groupCounty, municipalities]) => ({ county: groupCounty, municipalities }));
}
