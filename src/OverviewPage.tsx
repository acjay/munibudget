/**
 * The overview page for a town, which the site opens on. It starts from what a resident sees, the property tax
 * bill, split among the bodies on it (see `TaxBill`).
 *
 * It ends with a link to the numbers page, which has the detail.
 */

import type { MouseEvent, ReactElement } from 'react';

import type { TownFacts } from './data/townFacts.ts';
import { MetricValue } from './metrics/MetricValue.tsx';
import { TaxBill } from './sections/TaxBill.tsx';

/** What a link to another page about the town needs. */
export type ViewLink = { href: string; onClick: (event: MouseEvent<HTMLAnchorElement>) => void };

type OverviewPageProps = {
  facts: TownFacts;

  /** The link to the numbers page. */
  numbersLink: ViewLink;
};

export function OverviewPage({ facts, numbersLink }: OverviewPageProps): ReactElement {
  return (
    <>
      <p className="lede opening">
        {facts.place} is a <MetricValue id="municipalityType">{facts.kind}</MetricValue> in <MetricValue id="county" />,
        with <MetricValue id="population" /> residents. Here is what its property tax pays for.
      </p>

      <TaxBill facts={facts} />

      <a className="numbers-link" {...numbersLink}>
        <strong>See all of {facts.place}’s numbers</strong>
        <span>
          What the schools and the town spend on, home prices and tax rates, debt, who lives here, what a new cost would
          add to a bill, and notes on the data.
        </span>
      </a>
    </>
  );
}
