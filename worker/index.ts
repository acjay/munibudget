/**
 * The site's Worker: the small part of the site that runs on Cloudflare's servers. It serves the
 * project's stored copies of the documents that the figures came from, at `/source/<sha256>.<extension>`.
 * Cloudflare serves everything else as static files, without calling it (see `wrangler.jsonc`).
 *
 * The copies are in the project's private R2 bucket, `munibudget-data`. The Worker only ever reads from
 * it, and only serves the files listed in `src/data/sources.json`, so nothing else in the bucket can be
 * reached through the site.
 */

import { copyFileName, COPY_PATH_PREFIX, parseSources, type SourceCopy } from '../src/data/sources.ts';
import sourcesJson from '../src/data/sources.json' with { type: 'json' };

/** What Cloudflare gives the Worker, set in `wrangler.jsonc`. */
export type Environment = {
  /** The project's bucket of stored files. */
  DATA: Pick<R2Bucket, 'get'>;
};

/** How long browsers may keep a copy, in seconds: a year. A file's name comes from its contents, so it never changes. */
const COPY_LIFETIME = 365 * 24 * 60 * 60;

/** The media types that a browser shows in a tab. It downloads the rest. */
const SHOWN_IN_BROWSER = ['application/pdf', 'text/plain'];

/** The copies that may be served, by file name. */
const COPIES = new Map<string, SourceCopy>(
  [...parseSources(sourcesJson).values()].flatMap(({ copy }) => (copy ? [[copyFileName(copy), copy] as const] : [])),
);

/** A short plain-text answer for a request that gets no file. Browsers do not keep it. */
function refusal(status: 404 | 405, message: string): Response {
  const headers = new Headers({ 'Cache-Control': 'no-store' });
  if (status === 405) {
    headers.set('Allow', 'GET, HEAD');
  }

  return new Response(message, { status, headers });
}

/**
 * Answers one request. Takes the request and the Worker's environment. Gives the file, or 304 if the
 * browser already has it, or 404 if the site does not cite it or the bucket does not have it.
 */
export async function handleRequest(request: Request, environment: Environment): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return refusal(405, 'Only GET and HEAD requests are answered here.');
  }

  const { pathname } = new URL(request.url);
  const name = pathname.startsWith(COPY_PATH_PREFIX) ? pathname.slice(COPY_PATH_PREFIX.length) : '';
  const copy = COPIES.get(name);
  if (!copy) {
    return refusal(404, 'There is no such document.');
  }

  // Cloudflare R2, https://developers.cloudflare.com/r2/api/workers/workers-api-reference/: gets the file, or only
  // its details if the browser's own copy, named in the request's headers, is current.
  const stored = await environment.DATA.get(`files/${name}`, { onlyIf: request.headers });
  if (!stored) {
    console.error(`The bucket has no file ${name}, which the site cites.`);

    return refusal(404, 'The stored copy of this document is missing.');
  }

  const headers = new Headers({
    'Content-Type': copy.mediaType,
    'Content-Disposition': SHOWN_IN_BROWSER.includes(copy.mediaType) ? 'inline' : 'attachment',
    'Cache-Control': `public, max-age=${COPY_LIFETIME}, immutable`,
    ETag: stored.httpEtag,

    // The documents come from many publishers, so browsers must not guess that one is a web page and run it.
    'X-Content-Type-Options': 'nosniff',
  });

  if (!('body' in stored)) {
    return new Response(null, { status: 304, headers });
  }

  headers.set('Content-Length', String(stored.size));
  if (request.method === 'HEAD') {
    await stored.body.cancel();

    return new Response(null, { headers });
  }

  return new Response(stored.body, { headers });
}

export default { fetch: handleRequest } satisfies ExportedHandler<Environment>;
