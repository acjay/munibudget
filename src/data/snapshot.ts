/**
 * Reading the snapshot: the data repository's files (acjay/munibudget-data) as they are at the commit that
 * `data.lock.json` pins, which `scripts/build-data.ts` downloads.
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
import { sourceCopySchema, sourceIdSchema, type Source, type SourceCopy, type SourceId } from './sources.ts';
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

/** Degrees that hold all of New Jersey, to catch coordinates that are swapped or wrong. */
const NEW_JERSEY_BOUNDS = { latitude: [38.8, 41.4], longitude: [-75.6, -73.8] } as const;

/** A column of degrees within the given bounds, which can be blank, or missing from the table. */
function coordinateSchema([least, most]: readonly [number, number]): z.ZodType<number | undefined> {
  return z.preprocess((cell) => (cell === '' ? undefined : cell), z.coerce.number().min(least).max(most).optional());
}

const municipalityRowSchema = z.object({
  muni_code: z.string().regex(/^\d{4}$/),
  name: z.string().min(1),
  county: z.string().min(1),
  land_area_sq_mi: z.coerce.number().positive(),
  latitude: coordinateSchema(NEW_JERSEY_BOUNDS.latitude),
  longitude: coordinateSchema(NEW_JERSEY_BOUNDS.longitude),
});

const sourcePathRowSchema = z.object({ staged_path: z.string(), sha256: z.string(), source_id: sourceIdSchema });

const nameCorrectionsSchema = z.object({
  corrections: z.array(z.object({ code: z.string(), listed: z.string(), corrected: z.string() })),
});

const sourceRecordSchema = z.object({
  id: sourceIdSchema,
  title: z.string(),
  publisher: z.string(),
  originalUrl: z.string(),
  originalUnavailable: z.string().optional(),
  versions: z.array(z.object({ sha256: z.string(), mediaType: z.string() })),
});

type SourceRecord = z.infer<typeof sourceRecordSchema>;

/**
 * The start of the ids of the state's lists of every property, whose stored copies the site does not
 * serve. They describe individual homes, and the state may later remove details from its own copy to
 * protect a person. They are also about 250 MB each. The site links to the state's copy instead.
 */
const PROPERTY_LIST_PREFIX = 'nj-taxation/mod-iv/';

const unrecordedSourcesSchema = z.object({
  sources: z.array(z.object({ id: sourceIdSchema, title: z.string(), publisher: z.string() })),
});

/** A town whose file the site cannot use, and why. */
export type TownLeftOut = { name: string; reason: string };

/** The towns whose files the site can use, sorted by name, and those it leaves out. */
export type TownsRead = { towns: TownFacts[]; leftOut: TownLeftOut[] };

/** The name in a town's file, for messages about a file that may not have one. */
const namedTownSchema = z.object({ town: z.object({ name: z.string() }) });

/** What to call a town's file in a message. */
function nameOfTown(json: unknown): string {
  const parsed = namedTownSchema.safeParse(json);

  return parsed.success ? parsed.data.town.name : 'A town without a name';
}

/** An error's message, with a Zod error's problems listed in words. */
function messageOf(error: unknown): string {
  if (error instanceof z.ZodError) {
    return z.prettifyError(error);
  }

  return error instanceof Error ? error.message : String(error);
}

/**
 * Every town's facts. A town whose file has an error is left out, with the reason, so that it does not stop
 * the other towns from being shown. `checkTown` can refuse a town too, by throwing. Throws if no town at all
 * can be used, because then the fault is probably not in the towns.
 */
export function townsFromSnapshot(files: SnapshotFiles, checkTown: (town: TownFacts) => void = () => {}): TownsRead {
  const municipalities = z.array(municipalityRowSchema).parse(csvParse(files.municipalitiesCsv));
  const sourcePaths = z.array(sourcePathRowSchema).parse(csvParse(files.sourcePathsCsv));
  const context: CollectedContext = {
    landAreaByCode: new Map(municipalities.map((row) => [row.muni_code, row.land_area_sq_mi])),
    locationByCode: new Map(
      municipalities.flatMap(({ muni_code: code, latitude, longitude }) =>
        latitude === undefined || longitude === undefined ? [] : [[code, { latitude, longitude }]],
      ),
    ),
    sourceByPath: new Map(sourcePaths.map((row) => [row.staged_path, row.source_id])),
  };

  const towns: TownFacts[] = [];
  const leftOut: TownLeftOut[] = [];
  for (const json of files.towns) {
    try {
      const town = townFactsFromCollected(json, context);
      if (towns.some((other) => other.key === town.key)) {
        throw new Error(`Another town already has the key "${town.key}", which links to a town use.`);
      }

      checkTown(town);
      towns.push(town);
    } catch (error) {
      leftOut.push({ name: nameOfTown(json), reason: messageOf(error) });
    }
  }

  if (towns.length === 0) {
    throw new Error(
      `None of the towns can be used.\n${leftOut.map(({ name, reason }) => `${name}: ${reason}`).join('\n')}`,
    );
  }

  return { towns: towns.sort((first, second) => first.place.localeCompare(second.place)), leftOut };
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
 * The stored copy that a source's figures were read from, or null for a list of every property. The
 * list of source paths names the file, and the source's record gives its type. Throws if they do not
 * settle on one file, because the page must not link to a file that the figures did not come from.
 */
function copyOf(record: SourceRecord, paths: z.infer<typeof sourcePathRowSchema>[]): SourceCopy | null {
  if (record.id.startsWith(PROPERTY_LIST_PREFIX)) {
    return null;
  }

  const files = new Map(paths.filter((path) => path.source_id === record.id).map((path) => [path.sha256, path]));
  const [file] = files.values();
  const version = record.versions.find((candidate) => candidate.sha256 === file?.sha256);
  if (files.size !== 1 || !version) {
    throw new Error(`Cannot tell which stored file the figures from ${record.id} were read from.`);
  }

  const extension = file.staged_path.slice(file.staged_path.lastIndexOf('.') + 1).toLowerCase();

  return sourceCopySchema.parse({ sha256: file.sha256, extension, mediaType: version.mediaType });
}

/** What `sourcesFromRecords` reads. */
export type SourceDescriptions = {
  /** The parsed JSON of each source record. */
  records: unknown[];

  /** The parsed JSON of `data/unrecorded-sources.json`: the sources with no record yet. */
  unrecorded: unknown;

  /** The data repository's list of source paths, as CSV text. */
  sourcePathsCsv: string;
};

/**
 * The sources with the given ids, sorted by id. Throws if a source has neither a record nor a
 * description among the unrecorded ones, or has both, or if its stored copy cannot be identified.
 */
export function sourcesFromRecords(ids: SourceId[], descriptions: SourceDescriptions): Source[] {
  const records = new Map(
    z
      .array(sourceRecordSchema)
      .parse(descriptions.records)
      .map((record) => [record.id, record]),
  );
  const { sources: unrecorded } = unrecordedSourcesSchema.parse(descriptions.unrecorded);
  const paths = z.array(sourcePathRowSchema).parse(csvParse(descriptions.sourcePathsCsv));
  const recordedSince = unrecorded.find((source) => records.has(source.id));
  if (recordedSince) {
    throw new Error(`${recordedSince.id} has a source record now, so remove it from the unrecorded sources.`);
  }

  return [...ids].sort().map((id) => {
    const record = records.get(id);
    if (record) {
      const { title, publisher, originalUrl, originalUnavailable } = record;

      return {
        id,
        title,
        publisher,
        originalUrl: originalUnavailable === undefined ? originalUrl : null,
        copy: copyOf(record, paths),
      };
    }

    const description = unrecorded.find((source) => source.id === id);
    if (!description) {
      throw new Error(`There is no source record for ${id}.`);
    }

    return { ...description, originalUrl: null, copy: null };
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
