/**
 * Reading the snapshot: the files that `npm run data:pull` copies from the data repository
 * (acjay/munibudget-data) into `data/snapshot/`, at the commit named in its `VERSION` file.
 *
 * - `townsFromSnapshot` turns the towns' files into the figures the site shows.
 * - `directoryFromSnapshot` lists every municipality, for the town chooser.
 * - `sourcesFromRecords` lists the sources that those figures cite.
 *
 * Each takes the files' contents, already read, and throws an error naming what is wrong if a file does
 * not have what the site needs. Only the build script and the tests use this module, not the page.
 */

import { csvParse } from 'd3-dsv';
import { z } from 'zod';

import { townFactsFromCollected, type CollectedContext } from './collected.ts';
import type { Municipality } from './municipalityDirectory.ts';
import { sourceIdSchema, type Source, type SourceId } from './sources.ts';
import type { TownFacts } from './townFacts.ts';

/** The files the towns' figures come from. */
export type SnapshotFiles = {
  /** The parsed JSON of each town's file. */
  towns: unknown[];

  /** The data repository's table of municipalities, as CSV text. */
  municipalitiesCsv: string;

  /** The data repository's list that gives the source of each file path its tables cite, as CSV text. */
  sourcePathsCsv: string;
};

const municipalityRowSchema = z.object({
  muni_code: z.string().regex(/^\d{4}$/),
  name: z.string().min(1),
  county: z.string().min(1),
  land_area_sq_mi: z.coerce.number().positive(),
});

const sourcePathRowSchema = z.object({ staged_path: z.string(), source_id: sourceIdSchema });

const nameCorrectionsSchema = z.object({
  corrections: z.array(z.object({ code: z.string(), listed: z.string(), corrected: z.string() })),
});

const sourceRecordSchema = z.object({
  id: sourceIdSchema,
  title: z.string(),
  publisher: z.string(),
  originalUrl: z.string(),
  originalUnavailable: z.string().optional(),
});

const unrecordedSourcesSchema = z.object({
  sources: z.array(z.object({ id: sourceIdSchema, title: z.string(), publisher: z.string() })),
});

/** Every town's facts, sorted by name. */
export function townsFromSnapshot(files: SnapshotFiles): TownFacts[] {
  const landAreas = z.array(municipalityRowSchema).parse(csvParse(files.municipalitiesCsv));
  const sourcePaths = z.array(sourcePathRowSchema).parse(csvParse(files.sourcePathsCsv));
  const context: CollectedContext = {
    landAreaByCode: new Map(landAreas.map((row) => [row.muni_code, row.land_area_sq_mi])),
    sourceByPath: new Map(sourcePaths.map((row) => [row.staged_path, row.source_id])),
  };

  return files.towns
    .map((json) => townFactsFromCollected(json, context))
    .sort((first, second) => first.place.localeCompare(second.place));
}

/**
 * Every municipality in the state, sorted by county and name. Takes the table of municipalities, and the
 * parsed JSON of `data/municipality-name-corrections.json`, whose corrections replace slips in the
 * state's list. Throws if a correction no longer matches the table, which means that it was fixed there
 * and the correction can go.
 */
export function directoryFromSnapshot(municipalitiesCsv: string, correctionsJson: unknown): Municipality[] {
  const rows = z.array(municipalityRowSchema).parse(csvParse(municipalitiesCsv));
  const { corrections } = nameCorrectionsSchema.parse(correctionsJson);
  for (const { code, listed } of corrections) {
    if (rows.find((row) => row.muni_code === code)?.name !== listed) {
      throw new Error(`The table no longer lists ${code} as "${listed}", so its name correction must be removed.`);
    }
  }

  return rows
    .map((row) => ({
      stateCode: row.muni_code,
      name: corrections.find((correction) => correction.code === row.muni_code)?.corrected ?? row.name,
      county: row.county,
    }))
    .sort((first, second) => first.county.localeCompare(second.county) || first.name.localeCompare(second.name));
}

/**
 * The sources with the given ids, sorted by id. Takes the parsed JSON of their source records, and of
 * `data/unrecorded-sources.json`, which describes the sources that the data repository has no record of
 * yet. Throws if a source is in neither, or in both.
 */
export function sourcesFromRecords(ids: SourceId[], recordsJson: unknown[], unrecordedJson: unknown): Source[] {
  const records = new Map(
    z
      .array(sourceRecordSchema)
      .parse(recordsJson)
      .map((record) => [record.id, record]),
  );
  const { sources: unrecorded } = unrecordedSourcesSchema.parse(unrecordedJson);
  const recordedSince = unrecorded.find((source) => records.has(source.id));
  if (recordedSince) {
    throw new Error(`${recordedSince.id} has a source record now, so remove it from the unrecorded sources.`);
  }

  return [...ids].sort().map((id) => {
    const record = records.get(id);
    if (record) {
      const { title, publisher, originalUrl, originalUnavailable } = record;

      return { id, title, publisher, originalUrl: originalUnavailable === undefined ? originalUrl : null };
    }

    const description = unrecorded.find((source) => source.id === id);
    if (!description) {
      throw new Error(`There is no source record for ${id}.`);
    }

    return { ...description, originalUrl: null };
  });
}

/** Every source id that a value names, at any depth: the contents of each `sources` list in it, once each. */
export function sourceIdsIn(value: unknown): SourceId[] {
  if (typeof value !== 'object' || value === null) {
    return [];
  }

  const found = Object.entries(value).flatMap(([name, content]) =>
    name === 'sources' ? z.array(sourceIdSchema).parse(content) : sourceIdsIn(content),
  );

  return [...new Set(found)];
}
