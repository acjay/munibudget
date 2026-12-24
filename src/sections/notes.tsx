/**
 * Small notes that go with a section's figures: where they came from, and what is not collected yet.
 */

import type { ReactElement } from 'react';

type SourceLineProps = {
  /** The year the figures describe, or a description of the years, e.g. "2024" or "2020 to 2024". */
  year: number | string;
  sources: string[];
};

/** A line under a section's figures, naming their year and sources. */
export function SourceLine({ year, sources }: SourceLineProps): ReactElement {
  return (
    <p className="source-line">
      {year} · {sources.length > 1 ? 'Sources' : 'Source'}: {sources.join('; ')}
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
