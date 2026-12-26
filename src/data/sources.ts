/**
 * The sources of the site's figures: each one a document published by a government body, such as a
 * town's budget or a state table. A figure names its sources by id, and the page looks them up in
 * `src/data/sources.json`, which `scripts/build-town-data.ts` makes from the data repository's source
 * records (see `sourcesFromRecords` in `src/data/snapshot.ts`).
 */

import { z } from 'zod';

/** A source's id: its publisher, series, year and scope, e.g. "nj-taxation/mod-iv/2025/statewide". */
export type SourceId = string;

/** A source, as the page shows it. */
export type Source = {
  id: SourceId;
  title: string;
  publisher: string;

  /** The document's address on the publisher's own site, or null if it is not known or no longer there. */
  originalUrl: string | null;
};

const SOURCE_ID_PATTERN = /^[a-z0-9-]+\/[a-z0-9-]+\/\d{4}(?:-\d{4})?\/[a-z0-9-]+$/;

export const sourceIdSchema = z.string().regex(SOURCE_ID_PATTERN) satisfies z.ZodType<SourceId>;

/** The ids of a figure's sources: at least one, so that nothing on the page is untraceable. */
export const sourceIdsSchema = z.array(sourceIdSchema).min(1);

const sourceSchema = z.object({
  id: sourceIdSchema,
  title: z.string(),
  publisher: z.string(),
  originalUrl: z.url({ protocol: /^https?$/ }).nullable(),
}) satisfies z.ZodType<Source>;

/**
 * Checks the site's list of sources (`src/data/sources.json`) and returns them by id. Takes the file's
 * parsed JSON. Throws a Zod error naming each field that is missing or of the wrong type.
 */
export function parseSources(json: unknown): Map<SourceId, Source> {
  return new Map(
    z
      .array(sourceSchema)
      .parse(json)
      .map((source) => [source.id, source]),
  );
}
