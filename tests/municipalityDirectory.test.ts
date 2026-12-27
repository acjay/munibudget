import { describe, expect, it } from 'vitest';

import directoryJson from '../src/data/municipalities.json';
import { parseDirectory, searchDirectory } from '../src/data/municipalityDirectory.ts';
import { parseTowns } from '../src/data/townFacts.ts';
import townsJson from '../src/data/towns.json';

const directory = parseDirectory(directoryJson);

/** The names a search finds, in order. */
function namesFound(query: string, county: string | null = null): string[] {
  return searchDirectory(directory, query, county).flatMap((group) => group.municipalities.map(({ name }) => name));
}

describe('the municipality directory', () => {
  it('has all 564 municipalities in 21 counties, each with its own code', () => {
    expect(directory).toHaveLength(564);
    expect(new Set(directory.map(({ stateCode }) => stateCode)).size).toBe(564);
    expect(searchDirectory(directory, '', null)).toHaveLength(21);
  });

  it('has every town the site has data for, in the same county', () => {
    for (const town of parseTowns(townsJson)) {
      const entry = directory.find(({ stateCode }) => stateCode === town.stateCode);

      // The site adds the county to the name of a town that shares it with another, e.g. "Washington Township (Gloucester)".
      expect(entry?.name.startsWith(town.place.replace(` (${town.county})`, '')), town.place).toBe(true);
      expect(entry?.county).toBe(town.county);
    }
  });

  it('never gives two municipalities of a county the same name', () => {
    expect(new Set(directory.map(({ name, county }) => `${name}, ${county}`)).size).toBe(564);
  });
});

describe('searchDirectory', () => {
  it('matches the start of any word of the name, ignoring case', () => {
    expect(namesFound('PLAINF', 'Middlesex')).toEqual(['South Plainfield Borough']);
    expect(namesFound('etuchen')).toEqual([]);
  });

  it('ignores hyphens and spaces, and reads "Mt" as "Mount"', () => {
    expect(namesFound('hohokus')).toEqual(['Ho-Ho-Kus Borough']);
    expect(namesFound('ho ho k')).toEqual(['Ho-Ho-Kus Borough']);
    expect(namesFound('mt laurel')).toEqual(['Mount Laurel Township']);
  });

  it('matches the type of municipality only after the place', () => {
    expect(namesFound('chester t')).toEqual(['Chester Township']);
    expect(namesFound('bor')).toEqual(['Bordentown City', 'Bordentown Township']);
    expect(namesFound('jersey city')).toEqual(['Jersey City']);
  });

  it('keeps to the chosen county', () => {
    expect(namesFound('', 'Middlesex')).toHaveLength(25);
    expect(namesFound('washington', 'Morris')).toEqual(['Washington Township']);
    expect(namesFound('princeton', 'Middlesex')).toEqual([]);
  });
});
