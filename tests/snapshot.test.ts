/** Tests for building the site's data from the data repository: the sources, and the municipalities' names. */

import { describe, expect, it } from 'vitest';

import { directoryFromSnapshot, sourceIdsIn, sourcesFromRecords } from '../src/data/snapshot.ts';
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

describe('sourcesFromRecords', () => {
  const id = 'publisher/series/2025/statewide';
  const sha256 = 'a'.repeat(64);
  const record = {
    id,
    title: 'A table',
    publisher: 'A publisher',
    originalUrl: 'https://example.com/table.pdf',
    versions: [{ sha256, mediaType: 'application/pdf' }],
  };
  const sourcePathsCsv = `staged_path,sha256,source_id\nfolder/Table.PDF,${sha256},${id}\n`;
  const unrecorded = { sources: [] };

  it('gives no address for a document that is no longer online, but keeps its stored copy', () => {
    const records = [{ ...record, originalUnavailable: '2026-12-26' }];
    const [source] = sourcesFromRecords([id], { records, unrecorded, sourcePathsCsv });

    expect(source.originalUrl).toBeNull();
    expect(source.copy).toEqual({ sha256, extension: 'pdf', mediaType: 'application/pdf' });
  });

  it('refuses a source with no description, and one described twice', () => {
    expect(() => sourcesFromRecords([id], { records: [], unrecorded, sourcePathsCsv })).toThrow(/no source record/);
    expect(() =>
      sourcesFromRecords([id], { records: [record], unrecorded: { sources: [record] }, sourcePathsCsv }),
    ).toThrow(/has a source record now/);
  });

  it('refuses a source whose figures could have come from either of two files', () => {
    const twoFiles = `${sourcePathsCsv}folder/Table2.pdf,${'b'.repeat(64)},${id}\n`;

    expect(() => sourcesFromRecords([id], { records: [record], unrecorded, sourcePathsCsv: twoFiles })).toThrow(
      /which stored file/,
    );
  });

  it('gives no stored copy of the lists of every property', () => {
    const listId = 'nj-taxation/mod-iv/2025/statewide';
    const [source] = sourcesFromRecords([listId], {
      records: [{ ...record, id: listId }],
      unrecorded,
      sourcePathsCsv: sourcePathsCsv.replace(id, listId),
    });

    expect(source.copy).toBeNull();
  });
});

describe('directoryFromSnapshot', () => {
  it('refuses a name correction that the table no longer needs', () => {
    const csv = 'muni_code,name,county,land_area_sq_mi\n0906,Jersey City,Hudson,14.7\n';
    const fixed = { corrections: [{ code: '0906', listed: 'Jersey City City', corrected: 'Jersey City' }] };

    expect(() => directoryFromSnapshot(csv, fixed)).toThrow(/correction must be removed/);
  });
});
