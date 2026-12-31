/**
 * Reading the snapshot: the data repository's files (acjay/munibudget-data) as they are at the commit that
 * `data.lock.json` pins, which `scripts/build-data.ts` downloads.
 *
 * - `townsFromSnapshot` turns the towns' files into the figures the site shows.
 * - `directoryFromSnapshot` lists every municipality, for the town chooser.
 * - `sourceReader` gives a function that lists the sources that some figures cite.
 *
 * Each takes the files' contents, already read, and throws an error naming what is wrong if a file does
 * not have what the site needs. Only the build script and the tests use this module, not the page.
 */

import { csvParse } from 'd3-dsv';
import { z } from 'zod';

import { splitName, townFromCollected, type CollectedContext } from './collected.ts';
import type { TownBudgetLines } from './budgetLines.ts';
import type { Municipality } from './municipalityDirectory.ts';
import { sourceCopySchema, sourceIdSchema, type Source, type SourceCopy, type SourceId } from './sources.ts';
import type { TownFacts } from './townFacts.ts';
import type { UnknownItem } from './unknownItems.ts';

/** The files the towns' figures come from. */
export type SnapshotFiles = {
  /** The parsed JSON of each town's file. */
  towns: unknown[];

  /** The data repository's table of municipalities, as CSV text. */
  municipalitiesCsv: string;

  /** The rows of the data repository's list that gives the source of each file path its tables cite. */
  sourcePaths: unknown;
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

/** A town whose file the site cannot use, and why. Its state code is null if the file does not give one. */
export type TownLeftOut = { name: string; stateCode: string | null; reason: string };

/** Something in a town's file that the site counts as "other", because its code does not know it. */
export type UnknownInTown = { name: string; item: UnknownItem };

/**
 * The towns whose files the site can use, sorted by name, with the lines of their budgets by the town's key, those it
 * leaves out, and what it does not know in the rest.
 */
export type TownsRead = {
  towns: TownFacts[];
  budgetLines: Record<string, TownBudgetLines>;
  leftOut: TownLeftOut[];
  unknown: UnknownInTown[];
};

/** What identifies a town in its file, read on its own because the rest of the file may have an error. */
const namedTownSchema = z.object({ town: z.object({ name: z.string(), dlgs_code: z.string(), county: z.string() }) });

type NamedTown = z.infer<typeof namedTownSchema>['town'];

/** What identifies the town of each file that says so. */
function namedTowns(files: unknown[]): NamedTown[] {
  return files.flatMap((json) => {
    const parsed = namedTownSchema.safeParse(json);

    return parsed.success ? [parsed.data.town] : [];
  });
}

/** What to call a town's file in a message: its name and county, as several towns can share a name. */
function nameOfTown(json: unknown): string {
  const [town] = namedTowns([json]);

  return town ? `${town.name}, ${town.county} County` : 'A town without a name';
}

/** An error's message, with a Zod error's problems listed in words. */
function messageOf(error: unknown): string {
  if (error instanceof z.ZodError) {
    return z.prettifyError(error);
  }

  return error instanceof Error ? error.message : String(error);
}

/**
 * The codes of municipalities that share their place's name with another in their county, such as Chatham
 * Borough and Chatham Township.
 */
function namesakeCodes(municipalities: z.infer<typeof municipalityRowSchema>[]): Set<string> {
  const placeIn = (row: { name: string; county: string }): string => `${splitName(row.name).place}, ${row.county}`;
  const counts = new Map<string, number>();
  for (const row of municipalities) {
    counts.set(placeIn(row), (counts.get(placeIn(row)) ?? 0) + 1);
  }

  return new Set(municipalities.filter((row) => (counts.get(placeIn(row)) ?? 0) > 1).map((row) => row.muni_code));
}

/**
 * What the site calls each town whose place's name is not enough, by its state code. A town whose county has
 * another of the same place, such as Chatham Borough, keeps its kind. So does one that shares its place with
 * another of the site's towns, and if that is still not enough, its county follows, as in "Washington Township
 * (Gloucester)".
 */
function placeNames(
  municipalities: z.infer<typeof municipalityRowSchema>[],
  towns: NamedTown[],
): CollectedContext['placeByCode'] {
  const inCounty = namesakeCodes(municipalities);

  /** Whether another of the site's towns has the same name, by some way of naming them. */
  function isShared(town: NamedTown, nameOf: (candidate: NamedTown) => string): boolean {
    return towns.some((other) => other.dlgs_code !== town.dlgs_code && nameOf(other) === nameOf(town));
  }

  return new Map(
    towns.flatMap((town): [string, string][] => {
      if (isShared(town, (candidate) => candidate.name)) {
        return [[town.dlgs_code, `${town.name} (${town.county})`]];
      }

      const needsKind = inCounty.has(town.dlgs_code) || isShared(town, (candidate) => splitName(candidate.name).place);

      return needsKind ? [[town.dlgs_code, town.name]] : [];
    }),
  );
}

/**
 * Every town's facts. A town whose file has an error is left out, with the reason, so that it does not stop
 * the other towns from being shown. `checkTown` can refuse a town too, by throwing. Throws if no town at all
 * can be used, because then the fault is probably not in the towns.
 */
export function townsFromSnapshot(files: SnapshotFiles, checkTown: (town: TownFacts) => void = () => {}): TownsRead {
  const municipalities = z.array(municipalityRowSchema).parse(csvParse(files.municipalitiesCsv));
  const sourcePaths = z.array(sourcePathRowSchema).parse(files.sourcePaths);
  const context: Omit<CollectedContext, 'reportUnknown'> = {
    landAreaByCode: new Map(municipalities.map((row) => [row.muni_code, row.land_area_sq_mi])),
    locationByCode: new Map(
      municipalities.flatMap(({ muni_code: code, latitude, longitude }) =>
        latitude === undefined || longitude === undefined ? [] : [[code, { latitude, longitude }]],
      ),
    ),
    sourceByPath: new Map(sourcePaths.map((row) => [row.staged_path, row.source_id])),
    placeByCode: placeNames(municipalities, namedTowns(files.towns)),
  };

  const towns: TownFacts[] = [];
  const budgetLines: TownsRead['budgetLines'] = {};
  const leftOut: TownLeftOut[] = [];
  const unknown: UnknownInTown[] = [];
  for (const json of files.towns) {
    const items: UnknownItem[] = [];
    try {
      const { facts: town, lines } = townFromCollected(json, { ...context, reportUnknown: (item) => items.push(item) });
      if (towns.some((other) => other.key === town.key)) {
        throw new Error(`Another town already has the key "${town.key}", which links to a town use.`);
      }

      checkTown(town);
      towns.push(town);
      budgetLines[town.key] = lines;
      unknown.push(...items.map((item) => ({ name: nameOfTown(json), item })));
    } catch (error) {
      leftOut.push({
        name: nameOfTown(json),
        stateCode: namedTowns([json])[0]?.dlgs_code ?? null,
        reason: messageOf(error),
      });
    }
  }

  if (towns.length === 0) {
    throw new Error(
      `None of the towns can be used.\n${leftOut.map(({ name, reason }) => `${name}: ${reason}`).join('\n')}`,
    );
  }

  return {
    towns: towns.sort((first, second) => first.place.localeCompare(second.place)),
    budgetLines,
    leftOut,
    unknown,
  };
}

/** Every municipality in the state, sorted by county and name, from the table of municipalities. */
export function directoryFromSnapshot(municipalitiesCsv: string): Municipality[] {
  const rows = z.array(municipalityRowSchema).parse(csvParse(municipalitiesCsv));

  return rows
    .map((row) => ({
      stateCode: row.muni_code,
      name: row.name,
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

/** What `sourceReader` reads. */
export type SourceDescriptions = {
  /** The parsed JSON of every source record. */
  records: unknown;

  /** The rows of the data repository's list of source paths. */
  sourcePaths: unknown;
};

/** What identifies a record, read on its own so that an error in a record that nothing cites does no harm. */
const identifiedRecordSchema = z.looseObject({ id: z.string() });

/**
 * A function that gives the sources with the given ids, sorted by id. It throws if a source has no record, if its
 * record has an error, or if its stored copy cannot be identified.
 */
export function sourceReader({ records, sourcePaths }: SourceDescriptions): (ids: SourceId[]) => Source[] {
  const recordById = new Map(
    z
      .array(identifiedRecordSchema)
      .parse(records)
      .map((record) => [record.id, record]),
  );
  const paths = z.array(sourcePathRowSchema).parse(sourcePaths);

  return (ids) =>
    [...ids].sort().map((id) => {
      const found = recordById.get(id);
      if (!found) {
        throw new Error(`There is no source record for ${id}.`);
      }

      const record = sourceRecordSchema.parse(found);
      const { title, publisher, originalUrl, originalUnavailable } = record;

      return {
        id,
        title,
        publisher,
        originalUrl: originalUnavailable === undefined ? originalUrl : null,
        copy: copyOf(record, paths),
      };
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
