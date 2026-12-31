/** Tests for the summary of data changes that goes in a pull request's description. */

import { describe, expect, it } from 'vitest';

import { describeChanges, hasChanges } from '../scripts/data-changes.ts';
import type { SiteDataBuild } from '../scripts/pulled-data.ts';
import municipalities from '../src/data/municipalities.json';
import { parseSources } from '../src/data/sources.ts';
import sourcesJson from '../src/data/sources.json';
import { parseTowns } from '../src/data/townFacts.ts';
import townsJson from '../src/data/towns.json';

const towns = parseTowns(townsJson);
const data = { towns, municipalities, sources: [...parseSources(sourcesJson).values()] };
const before: SiteDataBuild = { data, budgetLines: {}, leftOut: [], unknown: [] };

/** The data with Metuchen's population changed. */
function withPopulation(population: number): SiteDataBuild {
  const changed = towns.map((town) =>
    town.key === 'metuchen' ? { ...town, population: { ...town.population, value: population } } : town,
  );

  return { data: { ...data, towns: changed }, budgetLines: {}, leftOut: [], unknown: [] };
}

describe('describeChanges', () => {
  it('says so when nothing changed', () => {
    expect(describeChanges(before, before).match(/No changes\./g)).toHaveLength(2);
  });

  it('lists the figures that follow from a changed value, for that town only, and the value itself', () => {
    const description = describeChanges(before, withPopulation(20000));

    expect(description).toContain('| Metuchen | Population | 15,144 (');
    expect(description).toContain('| Metuchen | Spending per resident | $6,566 (');
    expect(description).toContain('| Towns | metuchen › population › value | 15,144 | 20,000 |');
    expect(description).toContain('(1)</summary>');
    expect(description).not.toContain('| Edison |');
  });

  it('shows no change when a list is only in another order', () => {
    expect(describeChanges(before, { ...before, data: { ...data, towns: towns.toReversed() } })).toContain(
      '(0)</summary>',
    );
  });

  it('names a new town, without listing its figures among the changes', () => {
    const withoutEdison = { ...before, data: { ...data, towns: towns.filter((town) => town.key !== 'edison') } };
    const description = describeChanges(withoutEdison, before);

    expect(hasChanges(withoutEdison, before)).toBe(true);
    expect(description).toContain('1 town added, 0 towns removed, and figures that change for 0 of the');
    expect(description).toMatch(/### New towns \(1\)\n\n- \*\*Middlesex[^\n]*Edison/);
    expect(description).toContain('| Towns | New entries | *none* | 1 |');
    expect(description).not.toContain('| Edison |');
    expect(description).not.toContain('edison ›');
  });

  it('names a town that is removed', () => {
    const withoutEdison = { ...before, data: { ...data, towns: towns.filter((town) => town.key !== 'edison') } };

    expect(describeChanges(before, withoutEdison)).toMatch(/### Towns removed \(1\)\n\n- \*\*Middlesex[^\n]*Edison/);
  });

  it('fits in a pull request even when nearly everything changes, and says how much it left out', () => {
    const renamed = municipalities.map((municipality) => ({
      ...municipality,
      name: `${municipality.name}, ${'a long name '.repeat(20)}`,
    }));
    const description = describeChanges(before, {
      data: { ...data, municipalities: renamed },
      leftOut: renamed.map(({ name }) => ({ name, stateCode: null, reason: 'a long reason '.repeat(100) })),
      unknown: renamed.map(({ name }) => ({ name, item: { kind: 'special district', name } })),
    });

    // GitHub's limit for a description.
    expect(description.length).toBeLessThan(65_536);
    expect(description).toMatch(/…and \d+ more, which do not fit here\./);
    expect(description).toMatch(/…and \d+ more towns\./);
    expect(description).toMatch(/…and \d+ more of them\./);
  });

  it('warns of what the site counts as other, and gives GitHub no "#1" to turn into a link', () => {
    const named = towns.map((town) =>
      town.key === 'metuchen'
        ? {
            ...town,
            levy: { ...town.levy, districts: [{ name: 'Lake District #1', kind: 'other' as const, levy: 1000 }] },
          }
        : town,
    );
    const after: SiteDataBuild = {
      data: { ...data, towns: named },
      leftOut: [{ name: 'Edison Township, Middlesex County', stateCode: '1205', reason: 'Bad "District #2"' }],
      unknown: [{ name: 'Metuchen Borough', item: { kind: 'special district', name: 'Lake District #1' } }],
    };
    const description = describeChanges(before, after);

    expect(hasChanges(before, after)).toBe(true);
    expect(description).toContain('- **Metuchen Borough:** the special district `Lake District #1`');

    // Outside code formatting, no "#" is followed by a digit.
    expect(description.replaceAll(/`[^`\n]*`/g, '')).not.toMatch(/#\d/);
  });
});

describe('the warnings of describeChanges', () => {
  const unknown = [{ name: 'Metuchen Borough', item: { kind: 'special district' as const, name: 'Lake District' } }];
  const leftOut = [{ name: 'Atlantis Township', stateCode: null, reason: 'A long reason' }];

  it('only name what was already so before the new data', () => {
    const known = { ...before, unknown, leftOut };
    const description = describeChanges(known, known);

    expect(description).not.toContain('⚠️');
    expect(description).toContain('Already so before this data: Atlantis Township.');
    expect(description).toContain('Already so before this data: Metuchen Borough.');
    expect(description).not.toContain('A long reason');
  });

  it('explain what is new, and name the rest', () => {
    const added = { name: 'Edison Township', item: { kind: 'special district' as const, name: 'Hill District' } };
    const description = describeChanges({ ...before, unknown }, { ...before, unknown: [...unknown, added] });

    expect(description).toContain('- **Edison Township:** the special district `Hill District`');
    expect(description).toContain('Already so before this data: Metuchen Borough.');
    expect(description).not.toContain('Lake District');
  });
});

describe('hasChanges', () => {
  it('is true only when a value differs', () => {
    expect(hasChanges(before, before)).toBe(false);
    expect(hasChanges(before, withPopulation(20000))).toBe(true);
  });
});
