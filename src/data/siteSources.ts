/** The sources that the site's figures cite, from `src/data/sources.json`, looked up by id. */

import { parseSources, type Source, type SourceId } from './sources.ts';
import sourcesJson from './sources.json';

/** Every source the figures cite, checked when the page loads. */
const SOURCES = parseSources(sourcesJson);

/** The source with an id. Throws if the site does not list it, which is a mistake in the site's data. */
export function sourceWithId(id: SourceId): Source {
  const source = SOURCES.get(id);
  if (!source) {
    throw new Error(`There is no source with the id ${id}.`);
  }

  return source;
}
