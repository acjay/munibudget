/**
 * The sources of the site's figures: each one a document published by a government body, such as a
 * town's budget or a state table. A figure names its sources by id, and the page looks them up in
 * `src/data/sources.json`, which `scripts/build-data.ts` makes from the data repository's source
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

  /** The project's stored copy, which the figures were read from, or null if the site does not serve it. */
  copy: SourceCopy | null;
};

/** A stored copy of a source's file. The project's R2 bucket holds it, under a name made from its hash. */
export type SourceCopy = {
  /** The SHA-256 hash of the file's contents, in hexadecimal. */
  sha256: string;

  /** The file's extension, without the dot, e.g. "pdf". */
  extension: string;

  /** The file's media type, e.g. "application/pdf". */
  mediaType: string;
};

/** The start of the address of every stored copy, which the site's Worker answers (see `worker/index.ts`). */
export const COPY_PATH_PREFIX = '/source/';

/** The name of a stored copy's file, e.g. "0c4f….xlsx". */
export function copyFileName({ sha256, extension }: SourceCopy): string {
  return `${sha256}.${extension}`;
}

const SOURCE_ID_PATTERN = /^[a-z0-9-]+\/[a-z0-9-]+\/\d{4}(?:-\d{4})?\/[a-z0-9-]+$/;

export const sourceIdSchema = z.string().regex(SOURCE_ID_PATTERN) satisfies z.ZodType<SourceId>;

/** The ids of a figure's sources: at least one, so that nothing on the page is untraceable. */
export const sourceIdsSchema = z.array(sourceIdSchema).min(1);

export const sourceCopySchema = z.object({
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  extension: z.string().regex(/^[a-z0-9]+$/),
  mediaType: z.string(),
}) satisfies z.ZodType<SourceCopy>;

const sourceSchema = z.object({
  id: sourceIdSchema,
  title: z.string(),
  publisher: z.string(),
  originalUrl: z.url({ protocol: /^https?$/ }).nullable(),
  copy: sourceCopySchema.nullable(),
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
