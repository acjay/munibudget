/**
 * Where the page's figures came from, and what is not collected yet, from the town's summary file.
 */

import type { ReactElement } from 'react';

import type { TownFacts } from '../data/townFacts.ts';

type SourcesProps = {
  facts: TownFacts;
};

export function Sources({ facts }: SourcesProps): ReactElement {
  return (
    <section>
      <h2>About these figures</h2>
      <p className="lede">
        The figures above come from a first, partial pull of state and town records, prepared {facts.prepared}. Each
        section names its year and sources. Years differ between sections, because each figure is the latest that was
        collected. Nothing above is estimated, though a few figures are worked out from others, as their notes say.
        Parts that are not collected yet are marked.
      </p>
      <h3>Not collected yet</h3>
      <ul className="gap-list">
        {facts.notCollected.map((gap) => (
          <li key={gap}>{gap}</li>
        ))}
      </ul>
    </section>
  );
}
