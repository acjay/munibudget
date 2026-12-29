/**
 * The overview page for a town, which a town opens on. It introduces the town and those it is compared with (see
 * `TownsAtAGlance`). It then starts from what a resident sees, the property tax bill, and answers three questions in
 * order:
 *
 * 1. Where does my property tax go? The reader's own bill, split among the bodies on it (see `TaxBill`).
 * 2. What do local services cost, and who pays? All of the money those bodies spend, together or one body at a time, as
 *    stacked bars for the compared towns (see `WhoPays`).
 * 3. Why do homes here pay more or less? The difference from another town, in steps that add up to it (see `TownGap`).
 *
 * It ends with a link to the numbers page, which has the detail.
 *
 * ## What the page counts
 *
 * The scope is the services on the property tax bill, and everyone who helps pay for them. Services that the bill does
 * not pay for, such as water paid for by its own fees, are left out. The county and special districts count only
 * their property tax, because their whole budgets are not collected yet.
 */

import type { ReactElement } from 'react';

import type { CostView } from './costView.ts';
import type { TownFacts } from './data/townFacts.ts';
import { MetricValue } from './metrics/MetricValue.tsx';
import { TaxBill } from './sections/TaxBill.tsx';
import { TownGap } from './sections/TownGap.tsx';
import { TownsAtAGlance } from './sections/TownsAtAGlance.tsx';
import type { PageLink } from './pageLink.ts';
import { WhoPays } from './sections/WhoPays.tsx';

type OverviewPageProps = {
  facts: TownFacts;

  /** What the section on the cost of services shows, and what to call when the reader changes it. */
  costView: CostView;
  onChangeCostView: (costView: CostView) => void;

  /** The link to the numbers page. */
  numbersLink: PageLink;

  /** Opens the town chooser. */
  onChooseTowns: () => void;
};

export function OverviewPage({
  facts,
  costView,
  onChangeCostView,
  numbersLink,
  onChooseTowns,
}: OverviewPageProps): ReactElement {
  return (
    <>
      <p className="lede opening">
        {facts.place} is a <MetricValue id="municipalityType">{facts.kind}</MetricValue> in <MetricValue id="county" />,
        with <MetricValue id="population" /> residents. Here is what its property tax pays for, who else pays, and why
        other towns are different.
      </p>

      <TownsAtAGlance facts={facts} />
      <TaxBill facts={facts} />
      <WhoPays facts={facts} view={costView} onChangeView={onChangeCostView} />
      <TownGap facts={facts} onChooseTowns={onChooseTowns} />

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
