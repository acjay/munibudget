/**
 * The panel that opens below a town's stacked bar when the reader chooses one of its parts: what the part is made of, as
 * a list of bars, largest first. A line on each bar marks the average of the other towns shown, so that a reader can see
 * at once what is unusual. A name that is underlined opens the drawer, which compares every town.
 */

import type { ReactElement } from 'react';

import { formatMoney, formatPercent } from '../budget/labels.ts';
import { costDetails, type CostDetail, type CostPart } from '../budget/costDetails.ts';
import { passedToSchoolsShare } from '../budget/townFigures.ts';
import { canExplainGap, costPerResident } from '../budget/townComparison.ts';
import type { TownFacts } from '../data/townFacts.ts';
import { MetricValue } from '../metrics/MetricValue.tsx';

/** A town's details for a part, and the total that shares are of. */
type TownDetails = { place: string; details: CostDetail[]; total: number };

/** The parts that can only be compared with towns whose budgets are all collected, because other towns lack some of it. */
const PARTS_NEEDING_BUDGETS: CostPart[] = ['stateAid', 'other'];

/** Whether a town's schools have budgets of their own, which hide most of what is spent on teaching. */
function hasSchoolBudgets(facts: TownFacts): boolean {
  return passedToSchoolsShare(facts) > 0;
}

/** The details of the towns that the part can be compared with. */
function comparableTowns(facts: TownFacts, part: CostPart, others: TownFacts[]): TownDetails[] {
  // Special districts have a town's own names, and the spending of schools with their own budgets is not split into kinds,
  // so there is nothing to set them against.
  if (part === 'districts' || (part === 'schools' && hasSchoolBudgets(facts))) {
    return [];
  }

  return others.flatMap((town) => {
    const details = costDetails(town, part);
    const isComparable =
      part === 'schools' ? !hasSchoolBudgets(town) : !PARTS_NEEDING_BUDGETS.includes(part) || canExplainGap(town);

    return details && isComparable ? [{ place: town.place, details, total: costPerResident(town).total }] : [];
  });
}

/** What a town's data cannot say about a part, or null if it has all of it. */
function limitNote(facts: TownFacts, part: CostPart): string | null {
  if (part === 'town' && !facts.budget) {
    return `This is only ${facts.place}’s property tax for the town. Its budget, which would say what it is spent on, is not collected yet.`;
  }

  if (part === 'schools' && !facts.schools) {
    return `This is only ${facts.place}’s property tax for the schools. The school budget is not collected yet.`;
  }

  if (part === 'schools' && hasSchoolBudgets(facts)) {
    return `The district passes ${formatPercent(passedToSchoolsShare(facts))} of this on to its schools, which each have a budget of their own. Those are not collected, so the amounts for teaching, support and buildings are too low, and are not compared with other towns here.`;
  }

  return PARTS_NEEDING_BUDGETS.includes(part) && !canExplainGap(facts)
    ? `This leaves out money for ${facts.place}’s own budget, which is not collected yet.`
    : null;
}

type CostDetailsProps = {
  facts: TownFacts;
  part: CostPart;

  /** The part's name, e.g. "State aid". */
  partName: string;

  /** The other towns that the bars show. */
  others: TownFacts[];

  /** Whether to show shares of the town's total rather than dollars. */
  shouldShowShares: boolean;
};

export function CostDetails({ facts, part, partName, others, shouldShowShares }: CostDetailsProps): ReactElement {
  const details = costDetails(facts, part) ?? [];
  const total = costPerResident(facts).total;
  const comparable = comparableTowns(facts, part, others);
  const note = limitNote(facts, part);
  const formatAmount = shouldShowShares ? formatPercent : formatMoney;

  /** An amount in the measure that the bars use. */
  const measured = (amount: number, ofTotal: number): number => (shouldShowShares ? amount / ofTotal : amount);

  /** The mean of the other towns' amounts for a detail, counting zero for a town without it; null without towns. */
  function averageOf(key: string): number | null {
    if (comparable.length === 0) {
      return null;
    }

    const amounts = comparable.map((town) =>
      measured(town.details.find((detail) => detail.key === key)?.amount ?? 0, town.total),
    );

    return amounts.reduce((sum, amount) => sum + amount, 0) / amounts.length;
  }

  const rows = details.map((detail) => ({
    ...detail,
    value: measured(detail.amount, total),
    average: averageOf(detail.key),
  }));
  const scaleMax = Math.max(...rows.flatMap((row) => [Math.abs(row.value), Math.abs(row.average ?? 0)]));

  return (
    <div className="cost-details">
      <h3>
        {partName} in {facts.place}
      </h3>
      {note && <p className="note">{note}</p>}
      <ul>
        {rows.map((row) => (
          <li key={row.key}>
            <span className="cost-detail-name">
              {row.metric ? <MetricValue id={row.metric}>{row.name}</MetricValue> : row.name}
            </span>
            <span className="cost-detail-track" aria-hidden="true">
              <span className="cost-detail-bar" style={{ width: `${(Math.abs(row.value) / scaleMax) * 100}%` }} />
              {row.average !== null && (
                <span
                  className="cost-detail-average"
                  style={{ left: `${(Math.abs(row.average) / scaleMax) * 100}%` }}
                />
              )}
            </span>
            <span className="cost-detail-value">
              {formatAmount(row.value)}
              {row.average !== null && (
                <span>
                  {comparable.length === 1 ? 'vs.' : 'avg.'} {formatAmount(row.average)}
                </span>
              )}
            </span>
            {!row.metric && <span className="cost-detail-description">{row.description}</span>}
          </li>
        ))}
      </ul>
      {rows.length > 0 && comparable.length > 0 && (
        <p className="note">
          {shouldShowShares ? 'Shares of all the services’ cost' : 'Dollars for each resident'}. The line on each bar is{' '}
          {comparable.length === 1
            ? `${comparable[0].place}, ${others.length === 1 ? 'the other town shown' : 'the only other town shown whose figures can be compared'}`
            : `the average of the ${comparable.length} other towns shown${comparable.length < others.length ? ' whose figures can be compared' : ''}`}
          .{rows.some((row) => row.metric) && ' Tap an underlined name to compare each town.'}
        </p>
      )}
    </div>
  );
}
