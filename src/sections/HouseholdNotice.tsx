/**
 * The notice that names the towns whose cost for each household looks high, because many of their residents live in
 * group quarters, such as dormitories. It is shown below the choice of measure, before the reader compares the bars.
 */

import type { ReactElement } from 'react';

import { groupQuartersShare } from '../budget/serviceCosts.ts';
import type { TownFacts } from '../data/townFacts.ts';
import { formatPercent } from '../budget/labels.ts';
import { NAME_LIST_FORMAT } from '../nameList.ts';

/** Takes the towns to name, at least one (see `hasManyInGroupQuarters`). */
export function HouseholdNotice({ towns }: { towns: TownFacts[] }): ReactElement {
  const shares = towns.map(
    (town, index) => `${formatPercent(groupQuartersShare(town))}${index === 0 ? ' of residents' : ''} in ${town.place}`,
  );

  return (
    <div className="notice">
      <p>
        <strong>
          The cost per household looks high in {NAME_LIST_FORMAT.format(towns.map((town) => town.place))}.
        </strong>
      </p>
      <p>
        About {NAME_LIST_FORMAT.format(shares)} live in places such as dormitories and nursing homes. They are not in
        households, but the cost of services includes them.
      </p>
    </div>
  );
}
