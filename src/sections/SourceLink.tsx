/**
 * A link to one of the figures' sources: the document's title, leading to the publisher's own copy.
 */

import type { ReactElement } from 'react';

import { sourceWithId } from '../data/siteSources.ts';
import type { SourceId } from '../data/sources.ts';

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
