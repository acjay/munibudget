/**
 * The files that the data repository keeps in R2, Cloudflare's file storage, rather than in git: the file of
 * figures for each town, and the descriptions of the sources that they cite. Two indexes in the repository list
 * the current version of each file by the hash of its contents: `site-files/index.json` and
 * `source-files/index.json`. So a commit of the data repository still fixes exactly what the site shows.
 *
 * - `townFilesIn` and `sourceFilesIn` read the indexes.
 * - `downloadFiles` downloads the files they list, and checks each against its hashes.
 */

import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { gunzipSync } from 'node:zlib';

import { z } from 'zod';

/** Where the data repository keeps the index of the towns' files. */
export const TOWN_INDEX_PATH = 'site-files/index.json';

/** Where the data repository keeps the index of the files about sources. */
export const SOURCE_INDEX_PATH = 'source-files/index.json';

/** The file with every source's record: its title, its publisher, its address and its stored copies. */
export const SOURCE_RECORDS_FILE = 'sources/source-records.json';

/** The file that gives the source of each path that the towns' files cite. */
export const SOURCE_PATHS_FILE = 'sources/source-paths.json';

/** The folder of the towns' files. The index also lists the counties' files, which the site does not use. */
export const TOWNS_FOLDER = 'data/munibudget';

/**
 * The data repository's Worker, which gives out these files from its private bucket without a token. See
 * https://github.com/acjay/munibudget-data/tree/main/r2-gateway.
 */
const GATEWAY_URL = 'https://munibudget-data.alanjay1.workers.dev';

const DOWNLOADS_AT_ONCE = 8;

/** How many times to try a download that fails because of the network or the server. */
const ATTEMPTS = 3;

/** The wait before trying again, which grows by as much with each attempt, in milliseconds. */
const RETRY_DELAY = 1000;

/** The longest that one download can take, in milliseconds. */
const DOWNLOAD_TIMEOUT = 30_000;

/** The lowest HTTP status that means the server failed, rather than that it refused the request. */
const FIRST_SERVER_ERROR = 500;

const sha256Schema = z.string().regex(/^[0-9a-f]{64}$/);

const indexSchema = z.object({
  files: z.array(
    z.object({
      /** Where the file belongs. The pattern keeps it inside the folder that the files are written to. */
      path: z.string().regex(/^(?:data\/munibudget|data\/counties|sources)\/[\w-]+\.json$/),

      /** The hash of the stored file, which is compressed, and of the JSON inside it. */
      sha256: sha256Schema,
      jsonSha256: sha256Schema,
    }),
  ),
});

/** One version of a stored file. */
export type StoredFile = z.infer<typeof indexSchema>['files'][number];

/** A stored file could not be downloaded, or is not the version that the index lists. */
export class DownloadError extends Error {}

/** The files that the text of an index lists. Throws if it is malformed. */
function filesIn(indexText: string): StoredFile[] {
  return indexSchema.parse(JSON.parse(indexText)).files;
}

/** The towns' files that the text of an index lists. Throws if the index is malformed or lists none. */
export function townFilesIn(indexText: string): StoredFile[] {
  const files = filesIn(indexText).filter((file) => dirname(file.path) === TOWNS_FOLDER);
  if (files.length === 0) {
    throw new Error(`${TOWN_INDEX_PATH} lists no towns' files.`);
  }

  return files;
}

/**
 * The files about sources that the site uses, from the text of their index, which also lists one it does not.
 * Throws if the index is malformed or lacks one of them.
 */
export function sourceFilesIn(indexText: string): StoredFile[] {
  const files = filesIn(indexText);

  return [SOURCE_RECORDS_FILE, SOURCE_PATHS_FILE].map((path) => {
    const file = files.find((candidate) => candidate.path === path);
    if (!file) {
      throw new Error(`${SOURCE_INDEX_PATH} does not list ${path}.`);
    }

    return file;
  });
}

function sha256Of(contents: Buffer): string {
  return createHash('sha256').update(contents).digest('hex');
}

/** The contents at an address. Tries again if the network or the server fails. Throws a `DownloadError`. */
async function download(url: string): Promise<Buffer> {
  for (let attempt = 1; ; attempt += 1) {
    let problem: string;
    let canRetry = true;
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT) });
      if (response.ok) {
        return Buffer.from(await response.arrayBuffer());
      }

      problem = `HTTP ${response.status}`;
      canRetry = response.status >= FIRST_SERVER_ERROR;
    } catch (error) {
      const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error;
      problem = cause instanceof Error ? cause.message : String(cause);
    }

    if (!canRetry || attempt === ATTEMPTS) {
      throw new DownloadError(`Could not download ${url}: ${problem}.`);
    }

    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY * attempt));
  }
}

/** Downloads one stored file and gives the JSON inside it. Throws a `DownloadError`, also if a hash is wrong. */
async function downloadFile(file: StoredFile, gatewayUrl: string): Promise<Buffer> {
  const name = basename(file.path, '.json');
  const compressed = await download(`${gatewayUrl}/public/site-files/${name}/${file.sha256}.json.gz`);
  if (sha256Of(compressed) !== file.sha256) {
    throw new DownloadError(`The stored copy of ${file.path} is not the version that the index lists.`);
  }

  const json = gunzipSync(compressed);
  if (sha256Of(json) !== file.jsonSha256) {
    throw new DownloadError(`The JSON in ${file.path} is not the version that the index lists.`);
  }

  return json;
}

/**
 * Downloads stored files into a folder, at the same paths as in the index. Takes another address for the
 * Worker, for tests. Throws a `DownloadError` if any file cannot be downloaded, or does not match its hashes.
 */
export async function downloadFiles(files: StoredFile[], folder: string, gatewayUrl = GATEWAY_URL): Promise<void> {
  for (const path of new Set(files.map((file) => dirname(file.path)))) {
    mkdirSync(join(folder, path), { recursive: true });
  }

  for (let start = 0; start < files.length; start += DOWNLOADS_AT_ONCE) {
    await Promise.all(
      files.slice(start, start + DOWNLOADS_AT_ONCE).map(async (file) => {
        writeFileSync(join(folder, file.path), await downloadFile(file, gatewayUrl));
      }),
    );
  }
}
