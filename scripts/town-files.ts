/**
 * The towns' files: the data repository's file of figures for each town, stored in R2, Cloudflare's file
 * storage. The repository's index, `site-files/index.json`, lists the current version of each by the hash
 * of its contents. So a commit of the data repository still fixes exactly which figures the site shows.
 *
 * - `townFilesIn` reads the index.
 * - `downloadTownFiles` downloads the files it lists, and checks each against its hashes.
 */

import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { gunzipSync } from 'node:zlib';

import { z } from 'zod';

/** Where the data repository keeps the index. */
export const INDEX_PATH = 'site-files/index.json';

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
      path: z.string().regex(/^data\/(?:munibudget|counties)\/[\w-]+\.json$/),

      /** The hash of the stored file, which is compressed, and of the JSON inside it. */
      sha256: sha256Schema,
      jsonSha256: sha256Schema,
    }),
  ),
});

/** One version of a town's file. */
export type TownFile = z.infer<typeof indexSchema>['files'][number];

/** A town's file could not be downloaded, or is not the version that the index lists. */
export class DownloadError extends Error {}

/** The towns' files that the text of an index lists. Throws if the index is malformed or lists none. */
export function townFilesIn(indexText: string): TownFile[] {
  const files = indexSchema.parse(JSON.parse(indexText)).files.filter((file) => dirname(file.path) === TOWNS_FOLDER);
  if (files.length === 0) {
    throw new Error(`${INDEX_PATH} lists no towns' files.`);
  }

  return files;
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

/** Downloads one town's file and gives the JSON inside it. Throws a `DownloadError`, also if a hash is wrong. */
async function downloadTownFile(file: TownFile, gatewayUrl: string): Promise<Buffer> {
  const name = basename(file.path, '.json');
  const compressed = await download(`${gatewayUrl}/public/site-files/${name}/${file.sha256}.json.gz`);
  if (sha256Of(compressed) !== file.sha256) {
    throw new DownloadError(`The stored copy of ${file.path} is not the version that ${INDEX_PATH} lists.`);
  }

  const json = gunzipSync(compressed);
  if (sha256Of(json) !== file.jsonSha256) {
    throw new DownloadError(`The JSON in ${file.path} is not the version that ${INDEX_PATH} lists.`);
  }

  return json;
}

/**
 * Downloads towns' files into a folder, at the same paths as in the index. Takes another address for the
 * Worker, for tests. Throws a `DownloadError` if any file cannot be downloaded, or does not match its hashes.
 */
export async function downloadTownFiles(files: TownFile[], folder: string, gatewayUrl = GATEWAY_URL): Promise<void> {
  mkdirSync(join(folder, TOWNS_FOLDER), { recursive: true });
  for (let start = 0; start < files.length; start += DOWNLOADS_AT_ONCE) {
    await Promise.all(
      files.slice(start, start + DOWNLOADS_AT_ONCE).map(async (file) => {
        writeFileSync(join(folder, file.path), await downloadTownFile(file, gatewayUrl));
      }),
    );
  }
}
