/** Tests for building the site's data from the data repository: the sources, and the municipalities' names. */

import { describe, expect, it } from 'vitest';

import { directoryFromSnapshot, sourceIdsIn, sourceReader } from '../src/data/snapshot.ts';
import { parseSources } from '../src/data/sources.ts';
import sourcesJson from '../src/data/sources.json';
import { parseTowns } from '../src/data/townFacts.ts';
import townsJson from '../src/data/towns.json';
import { MUNICIPALITY_LIST } from '../src/metrics/metrics.ts';

describe('the site’s sources', () => {
  it('are those that the figures cite, and no others', () => {
    const cited = sourceIdsIn([parseTowns(townsJson), MUNICIPALITY_LIST]);

    expect([...parseSources(sourcesJson).keys()].sort()).toEqual(cited.sort());
  });
});

describe('sourceReader', () => {
  const id = 'publisher/series/2025/statewide';
  const sha256 = 'a'.repeat(64);
  const record = {
    id,
    title: 'A table',
    publisher: 'A publisher',
    originalUrl: 'https://example.com/table.pdf',
    versions: [{ sha256, mediaType: 'application/pdf' }],
  };
  const path = { staged_path: 'folder/Table.PDF', sha256, source_id: id };

  it('gives no address for a document that is no longer online, but keeps its stored copy', () => {
    const records = [{ ...record, originalUnavailable: '2026-12-26' }];
    const [source] = sourceReader({ records, sourcePaths: [path] })([id]);

    expect(source.originalUrl).toBeNull();
    expect(source.copy).toEqual({ sha256, extension: 'pdf', mediaType: 'application/pdf' });
  });

  it('refuses a source with no record', () => {
    expect(() => sourceReader({ records: [], sourcePaths: [path] })([id])).toThrow(/no source record/);
  });

  it('ignores an error in a record that nothing cites', () => {
    const records = [record, { id: 'publisher/other/2025/statewide' }];

    expect(sourceReader({ records, sourcePaths: [path] })([id])).toHaveLength(1);
  });

  it('refuses a source whose figures could have come from either of two files', () => {
    const sourcePaths = [path, { ...path, staged_path: 'folder/Table2.pdf', sha256: 'b'.repeat(64) }];

    expect(() => sourceReader({ records: [record], sourcePaths })([id])).toThrow(/which stored file/);
  });

  it('gives no stored copy of the lists of every property', () => {
    const listId = 'nj-taxation/mod-iv/2025/statewide';
    const [source] = sourceReader({
      records: [{ ...record, id: listId }],
      sourcePaths: [{ ...path, source_id: listId }],
    })([listId]);

    expect(source.copy).toBeNull();
  });
});

describe('directoryFromSnapshot', () => {
  it('sorts the municipalities by county, then name', () => {
    const rows = ['0906,Jersey City,Hudson,14.7', '0901,Bayonne City,Hudson,5.8', '0102,Atlantic City,Atlantic,10.8'];
    const csv = `muni_code,name,county,land_area_sq_mi\n${rows.join('\n')}\n`;

    expect(directoryFromSnapshot(csv).map((municipality) => municipality.name)).toEqual([
      'Atlantic City',
      'Bayonne City',
      'Jersey City',
    ]);
  });
});
