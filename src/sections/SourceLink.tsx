/**
 * Links to one of the figures' sources: `SourceLink`, the document's title, leading to the publisher's own
 * copy, and `CopyLink`, leading to the copy that the project stored when it read the figures. The stored
 * copy still shows what the figures came from if the publisher changes or removes the document.
 */

import type { ReactElement } from 'react';

import { sourceWithId } from '../data/siteSources.ts';
import { copyFileName, COPY_PATH_PREFIX, type SourceId } from '../data/sources.ts';

/** The source's title, as a link that opens in a new tab, or as plain text if its address is not known. */
export function SourceLink({ id }: { id: SourceId }): ReactElement {
  const { title, originalUrl } = sourceWithId(id);
  if (originalUrl === null) {
    return <span>{title}</span>;
  }

  return (
    <a href={originalUrl} target="_blank" rel="noreferrer">
      {title}
    </a>
  );
}

/** A link to the project's stored copy of the source, on a line of its own, or nothing if the site serves none. */
export function CopyLink({ id }: { id: SourceId }): ReactElement | null {
  const { title, copy } = sourceWithId(id);
  if (!copy) {
    return null;
  }

  return (
    <div>
      <a
        href={`${COPY_PATH_PREFIX}${copyFileName(copy)}`}
        target="_blank"
        rel="noreferrer"
        aria-label={`Copy we used of ${title}`}
      >
        Copy we used
      </a>{' '}
      <span className="metric-source-publisher">({copy.extension.toUpperCase()})</span>
    </div>
  );
}
