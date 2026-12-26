/** Tests for the site's Worker, which serves the stored copies of source documents, with a stand-in for the bucket. */

import { describe, expect, it, vi } from 'vitest';

import { copyFileName, COPY_PATH_PREFIX, parseSources } from '../src/data/sources.ts';
import sourcesJson from '../src/data/sources.json';
import { handleRequest, type Environment } from '../worker/index.ts';

const CONTENTS = 'the file';
const ETAG = '"etag"';

const copies = [...parseSources(sourcesJson).values()].flatMap(({ copy }) => (copy ? [copy] : []));
const pdf = copies.find((copy) => copy.extension === 'pdf')!;
const spreadsheet = copies.find((copy) => copy.extension === 'xlsx')!;

/** A bucket that holds the named files, and answers as R2 does when the browser already has one. */
function environmentWith(...names: string[]): Environment {
  const get = async (key: string, options?: { onlyIf?: Headers }): Promise<unknown> => {
    if (!names.includes(key)) {
      return null;
    }

    const details = { httpEtag: ETAG, size: CONTENTS.length };

    return options?.onlyIf?.get('If-None-Match') === ETAG ? details : { ...details, body: new Response(CONTENTS).body };
  };

  return { DATA: { get } } as unknown as Environment;
}

function requestFor(name: string, init?: RequestInit): Request {
  return new Request(`https://site.example${COPY_PATH_PREFIX}${name}`, init);
}

describe('the stored copies', () => {
  const name = copyFileName(pdf);
  const environment = environmentWith(`files/${name}`, `files/${copyFileName(spreadsheet)}`, 'files/secret.pdf');

  it('serves a cited file, for a browser to show and keep', async () => {
    const response = await handleRequest(requestFor(name), environment);

    expect(response.status).toBe(200);
    expect(await response.text()).toBe(CONTENTS);
    expect(response.headers.get('Content-Type')).toBe('application/pdf');
    expect(response.headers.get('Content-Disposition')).toBe('inline');
    expect(response.headers.get('Cache-Control')).toContain('immutable');
  });

  it('has a browser download a spreadsheet', async () => {
    const response = await handleRequest(requestFor(copyFileName(spreadsheet)), environment);

    expect(response.headers.get('Content-Disposition')).toBe('attachment');
  });

  it('answers 304 when the browser has the file already, and sends no contents for HEAD', async () => {
    const unchanged = await handleRequest(requestFor(name, { headers: { 'If-None-Match': ETAG } }), environment);
    const head = await handleRequest(requestFor(name, { method: 'HEAD' }), environment);

    expect(unchanged.status).toBe(304);
    expect(head.status).toBe(200);
    expect(await head.text()).toBe('');
  });

  it('refuses a file the site does not cite, even if the bucket has it', async () => {
    expect((await handleRequest(requestFor('secret.pdf'), environment)).status).toBe(404);
  });

  it('answers 404, and logs it, when the bucket lacks a cited file', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    expect((await handleRequest(requestFor(name), environmentWith())).status).toBe(404);
    expect(log).toHaveBeenCalledOnce();
  });

  it('refuses to change anything', async () => {
    expect((await handleRequest(requestFor(name, { method: 'PUT', body: 'x' }), environment)).status).toBe(405);
  });
});
