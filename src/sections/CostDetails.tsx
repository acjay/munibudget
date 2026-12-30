/**
 * The panel that opens below a town's stacked bar when the reader chooses one of its parts: what the part is made of, as
 * a list of bars, largest first. A line on each bar marks the average of the other towns shown, so that a reader can see
 * at once what is unusual. Each amount opens the drawer, which compares every town and says where the amount comes from.
 *
 * The name of anything that a collected budget lists line by line is a button, which opens those lines below it (see
 * `LineItems`). Several can be open at a time, so that a reader can compare them.
 */

import { useId, useState, type ReactElement, type ReactNode } from 'react';

import { formatMoney, formatPercent } from '../budget/labels.ts';
import type { CostDetail } from '../budget/costDetails.ts';
import { lineSourcesOf } from '../budget/lineItems.ts';
import {
  areDetailsComparable,
  hasSchoolBudgets,
  isMinimumCost,
  isPayer,
  serviceCost,
  serviceDetails,
  UNKNOWN_USE,
  type CostBasis,
  type ServiceScope,
} from '../budget/serviceCosts.ts';
import { passedToSchoolsShare } from '../budget/townFigures.ts';
import type { TownFacts } from '../data/townFacts.ts';
import { useBudgetLines } from '../data/useBudgetLines.ts';
import { costMetricId, type CostMeasure } from '../metrics/costMetrics.ts';
import { MetricValue } from '../metrics/MetricValue.tsx';
import { LineItems } from './LineItems.tsx';

/** A town's details for a part, and the total that shares are of. */
type TownDetails = { place: string; details: CostDetail[]; total: number };

/** The most details that each have their description below them. A longer list would be hard to scan. */
const MAX_DESCRIBED_DETAILS = 5;

/** What a town's data cannot say about a part, or null if it has all of it. */
function limitNote(facts: TownFacts, scope: ServiceScope, part: string): string | null {
  const isTownUse = part === 'town' || (scope === 'town' && part === UNKNOWN_USE);
  const isSchoolUse = part === 'schools' || (scope === 'schools' && !isPayer(part));
  if (isTownUse && !facts.budget) {
    return `This is only ${facts.place}’s property tax for the town. Its budget, which would say what it is spent on, is not collected yet.`;
  }

  if (isSchoolUse && !facts.schools) {
    return `This is only ${facts.place}’s property tax for the schools. The school budget is not collected yet.`;
  }

  if (isSchoolUse && hasSchoolBudgets(facts)) {
    return `The district passes ${formatPercent(passedToSchoolsShare(facts))} of the schools’ money on to its schools, which each have a budget of their own. Those are not collected, so the amounts for teaching, support, and buildings are too low, and are not compared with other towns here.`;
  }

  return (part === 'stateAid' || part === 'other') && isMinimumCost(facts, scope)
    ? `This leaves out money for ${facts.place}’s own budget, which is not collected yet.`
    : null;
}

/** What the amounts are shares of. */
const SHARE_NOTES: Record<ServiceScope, string> = {
  all: 'Shares of all the services’ cost',
  schools: 'Shares of the schools’ cost',
  town: 'Shares of the town’s budget',
  county: 'Shares of the county’s property tax',
};

type DetailRowProps = {
  name: string;

  /** The bar, the amounts, and the description, which go beside and below the name. */
  children: ReactNode;

  /** The lines to show when the row is open, or null if no budget lists any, so that the row cannot be opened. */
  lines: ReactNode;
};

/** One detail of the part. If it has lines, its name is a button that shows and hides them. */
function DetailRow({ name, children, lines }: DetailRowProps): ReactElement {
  const [isOpen, setIsOpen] = useState(false);
  const linesId = useId();

  return (
    <li>
      {lines === null ? (
        <span>{name}</span>
      ) : (
        <button
          type="button"
          className="cost-detail-name"
          aria-expanded={isOpen}
          aria-controls={isOpen ? linesId : undefined}
          onClick={() => setIsOpen(!isOpen)}
        >
          {name}
          <span className="visually-hidden">, lines in the budget</span>
        </button>
      )}
      {children}
      {isOpen && (
        <div id={linesId} className="line-items">
          {lines}
        </div>
      )}
    </li>
  );
}

type CostDetailsProps = {
  facts: TownFacts;
  scope: ServiceScope;
  basis: CostBasis;

  /** The part's key in the service's cost (see `serviceDetails`). */
  part: string;

  /** The part's name, e.g. "State aid". */
  partName: string;

  /** The other towns that the bars show. */
  others: TownFacts[];

  /** Whether to show shares of the town's total rather than dollars. */
  shouldShowShares: boolean;
};

export function CostDetails({
  facts,
  scope,
  basis,
  part,
  partName,
  others,
  shouldShowShares,
}: CostDetailsProps): ReactElement {
  const details = serviceDetails(facts, scope, basis, part) ?? [];
  const total = serviceCost(facts, scope, basis)?.total ?? 0;
  const budgetLines = useBudgetLines(facts.key);

  /** Whether a town's details can be compared, in the measure shown: shares also need the whole cost that they are of. */
  const isComparable = (town: TownFacts): boolean =>
    areDetailsComparable(town, scope, part) && !(shouldShowShares && isMinimumCost(town, scope));
  const comparable: TownDetails[] = isComparable(facts)
    ? others.flatMap((town) => {
        const cost = serviceCost(town, scope, basis);
        const townDetails = serviceDetails(town, scope, basis, part);

        return cost && townDetails && isComparable(town)
          ? [{ place: town.place, details: townDetails, total: cost.total }]
          : [];
      })
    : [];
  const note = limitNote(facts, scope, part);
  const measure: CostMeasure = shouldShowShares ? 'share' : basis;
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
    lineSources: lineSourcesOf(facts, { scope, basis, part, detail: detail.key }),
  }));
  const scaleMax = Math.max(...rows.flatMap((row) => [Math.abs(row.value), Math.abs(row.average ?? 0)]));

  return (
    <div className="cost-details">
      <h3>
        {partName} in {facts.place}:{' '}
        <MetricValue id={costMetricId({ scope, measure, part, detail: null })} town={facts} />
      </h3>
      {note && <p className="note">{note}</p>}
      <ul>
        {rows.map((row) => (
          <DetailRow
            key={row.key}
            name={row.name}
            lines={
              row.lineSources.length > 0 ? (
                <LineItems
                  facts={facts}
                  sources={row.lineSources}
                  state={budgetLines}
                  basis={basis}
                  shareOf={shouldShowShares ? total : null}
                />
              ) : null
            }
          >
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
              <MetricValue id={costMetricId({ scope, measure, part, detail: row.key })} town={facts}>
                {formatAmount(row.value)}
              </MetricValue>
              {row.average !== null && (
                <span>
                  {comparable.length === 1 ? 'vs.' : 'avg.'} {formatAmount(row.average)}
                </span>
              )}
            </span>
            {rows.length <= MAX_DESCRIBED_DETAILS && <span className="cost-detail-description">{row.description}</span>}
          </DetailRow>
        ))}
      </ul>
      {rows.length > 0 && comparable.length > 0 && (
        <p className="note">
          {shouldShowShares ? SHARE_NOTES[scope] : `Dollars for each ${basis}`}. The line on each bar is{' '}
          {comparable.length === 1
            ? `${comparable[0].place}, ${others.length === 1 ? 'the other town shown' : 'the only other town shown whose figures can be compared'}`
            : `the average of the ${comparable.length} other towns shown${comparable.length < others.length ? ' whose figures can be compared' : ''}`}
          . Tap an amount to compare each town.
        </p>
      )}
    </div>
  );
}
