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
        The figures above come from state, county, town and Census records, prepared {facts.prepared}. Each section
        names its years and sources. Most are for 2025; where a figure was not available for 2025, its section says
        which year it is. Nothing above is estimated, though some figures are worked out from others, as their notes
        say.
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
