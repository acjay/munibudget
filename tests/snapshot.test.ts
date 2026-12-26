/** Tests for the site's data files: that they match the snapshot, and that every figure has a source. */

import { describe, expect, it } from 'vitest';

import { readJson, readSnapshotFiles, readSourceRecords, SNAPSHOT_FOLDER } from '../scripts/snapshot-files.ts';
import municipalitiesJson from '../src/data/municipalities.json';
import { directoryFromSnapshot, sourceIdsIn, sourcesFromRecords, townsFromSnapshot } from '../src/data/snapshot.ts';
import { parseSources } from '../src/data/sources.ts';
import sourcesJson from '../src/data/sources.json';
import { parseTowns } from '../src/data/townFacts.ts';
import townsJson from '../src/data/towns.json';
import { MUNICIPALITY_LIST } from '../src/metrics/metrics.ts';

const files = readSnapshotFiles(SNAPSHOT_FOLDER);
const corrections = readJson('data/municipality-name-corrections.json');
const unrecorded = readJson('data/unrecorded-sources.json');
const towns = parseTowns(townsJson);
const sourceIds = sourceIdsIn([towns, MUNICIPALITY_LIST]);

describe('the site’s data files', () => {
  it('match what the build script makes from the snapshot', () => {
    expect(towns).toEqual(townsFromSnapshot(files));
    expect(municipalitiesJson).toEqual(directoryFromSnapshot(files.municipalitiesCsv, corrections));
    expect(sourcesJson).toEqual(
      sourcesFromRecords(sourceIds, readSourceRecords(SNAPSHOT_FOLDER, sourceIds), unrecorded),
    );
  });

  it('describe every source that the figures cite, and no others', () => {
    expect([...parseSources(sourcesJson).keys()].sort()).toEqual([...sourceIds].sort());
  });
});

describe('sourcesFromRecords', () => {
  const id = 'publisher/series/2025/statewide';
  const record = { id, title: 'A table', publisher: 'A publisher', originalUrl: 'https://example.com/table.pdf' };

  it('gives no address for a document that is no longer online', () => {
    const [source] = sourcesFromRecords([id], [{ ...record, originalUnavailable: '2026-12-26' }], { sources: [] });

    expect(source.originalUrl).toBeNull();
  });

  it('refuses a source with no description, and one described twice', () => {
    expect(() => sourcesFromRecords([id], [], { sources: [] })).toThrow(/no source record/);
    expect(() => sourcesFromRecords([id], [record], { sources: [record] })).toThrow(/has a source record now/);
  });
});

describe('directoryFromSnapshot', () => {
  it('refuses a name correction that the table no longer needs', () => {
    const csv = 'muni_code,name,county,land_area_sq_mi\n0906,Jersey City,Hudson,14.7\n';
    const fixed = { corrections: [{ code: '0906', listed: 'Jersey City City', corrected: 'Jersey City' }] };

    expect(() => directoryFromSnapshot(csv, fixed)).toThrow(/correction must be removed/);
  });
});
