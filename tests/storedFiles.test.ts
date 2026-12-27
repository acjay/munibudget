/** Tests for downloading the files in R2, from a stand-in for the data repository's Worker. */

import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { DownloadError, downloadFiles, sourceFilesIn, townFilesIn, type StoredFile } from '../scripts/stored-files.ts';

const sha256Of = (contents: Buffer): string => createHash('sha256').update(contents).digest('hex');

const json = Buffer.from('{ "town": "Madeup" }\n');
const stored = gzipSync(json);
const file: StoredFile = { path: 'data/munibudget/Madeup.json', sha256: sha256Of(stored), jsonSha256: sha256Of(json) };

describe('townFilesIn', () => {
  const county = { ...file, path: 'data/counties/middlesex.json' };

  it('gives the towns’ files, and not the counties’', () => {
    expect(townFilesIn(JSON.stringify({ files: [county, file] }))).toEqual([file]);
  });

  it('refuses an index with no towns, a path outside the folder, or a malformed hash', () => {
    expect(() => townFilesIn(JSON.stringify({ files: [county] }))).toThrow(/lists no towns/);
    expect(() => townFilesIn(JSON.stringify({ files: [{ ...file, path: 'data/munibudget/../x.json' }] }))).toThrow(
      /path/,
    );
    expect(() => townFilesIn(JSON.stringify({ files: [{ ...file, sha256: 'abc' }] }))).toThrow(/sha256/);
  });
});

describe('sourceFilesIn', () => {
  const records = { ...file, path: 'sources/source-records.json' };
  const paths = { ...file, path: 'sources/source-paths.json' };
  const unused = { ...file, path: 'sources/source-unused.json' };

  it('gives the records and the paths, and refuses an index that lacks either', () => {
    expect(sourceFilesIn(JSON.stringify({ files: [paths, records, unused] }))).toEqual([records, paths]);
    expect(() => sourceFilesIn(JSON.stringify({ files: [records] }))).toThrow(/source-paths/);
  });
});

describe('downloadFiles', () => {
  let server: Server;
  let folder: string;
  let gatewayUrl: string;

  // What the stand-in answers to each request in turn. It repeats the last one.
  let answers: { status: number; body: Buffer }[];
  let requested: string[];

  beforeEach(async () => {
    folder = mkdtempSync(join(tmpdir(), 'munibudget-test-'));
    requested = [];
    server = createServer((request, response) => {
      const answer = answers[Math.min(requested.length, answers.length - 1)];
      requested.push(request.url ?? '');
      response.writeHead(answer.status).end(answer.body);
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    gatewayUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterEach(() => {
    server.close();
    rmSync(folder, { recursive: true });
  });

  it('writes the JSON inside the stored file', async () => {
    answers = [{ status: 200, body: stored }];
    await downloadFiles([file], folder, gatewayUrl);

    expect(readFileSync(join(folder, file.path))).toEqual(json);
    expect(requested).toEqual([`/public/site-files/Madeup/${file.sha256}.json.gz`]);
  });

  it('refuses a file whose contents are not the version listed', async () => {
    answers = [{ status: 200, body: gzipSync('{ "town": "Another" }') }];
    await expect(downloadFiles([file], folder, gatewayUrl)).rejects.toThrow(DownloadError);

    answers = [{ status: 200, body: stored }];
    const wrongInside = { ...file, jsonSha256: sha256Of(stored) };
    await expect(downloadFiles([wrongInside], folder, gatewayUrl)).rejects.toThrow(/JSON in/);
  });

  it('tries again when the server fails, and not when the file does not exist', async () => {
    answers = [
      { status: 503, body: Buffer.from('') },
      { status: 200, body: stored },
    ];
    await downloadFiles([file], folder, gatewayUrl);
    expect(requested).toHaveLength(2);

    requested = [];
    answers = [{ status: 404, body: Buffer.from('') }];
    await expect(downloadFiles([file], folder, gatewayUrl)).rejects.toThrow(/HTTP 404/);
    expect(requested).toHaveLength(1);
  });
});
