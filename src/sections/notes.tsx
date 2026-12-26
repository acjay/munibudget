/**
 * Small notes that go with a section's figures: where they came from, and what is not collected yet.
 */

import { Fragment, type ReactElement } from 'react';

import type { SourceId } from '../data/sources.ts';
import { SourceLink } from './SourceLink.tsx';

type SourceLineProps = {
  /** The year the figures describe, or a description of the years, e.g. "2024" or "2020 to 2024". */
  year: number | string;

  /** The figures' sources, in the order to list them. One that is named twice is listed once. */
  sources: SourceId[];
};

/** A line under a section's figures, naming their year, with a link to each source. */
export function SourceLine({ year, sources }: SourceLineProps): ReactElement {
  const distinct = [...new Set(sources)];

  return (
    <p className="source-line">
      {year} · {distinct.length > 1 ? 'Sources' : 'Source'}:{' '}
      {distinct.map((id, index) => (
        <Fragment key={id}>
          {index > 0 && '; '}
          <SourceLink id={id} />
        </Fragment>
      ))}
    </p>
  );
}

type NotCollectedProps = {
  /** What is missing, as a noun phrase, e.g. "How this bill splits among the schools and the town". */
  what: string;
};

/** A marked gap where a chart will go once its data is collected, instead of made-up numbers. */
export function NotCollected({ what }: NotCollectedProps): ReactElement {
  return (
    <p className="not-collected">
      <strong>Not collected yet:</strong> {what}.
    </p>
  );
}
