/**
 * The lines of the budgets behind one category, which open below the category when the reader chooses its name (see
 * `CostDetails`). There is a table for each budget that has lines in the category, with a link to the budget itself.
 *
 * Each line has the label that the budget prints, its amount there, so that a reader can find it in the document, and
 * the same amount in the measure that the bars use. A long table shows only its largest lines until the reader asks
 * for the rest.
 */

import { useState, type ReactElement } from 'react';

import { formatMoney, formatPercent, formatPercentPrecise } from '../budget/labels.ts';
import { lineItemsOf, type LineItem, type LineSource } from '../budget/lineItems.ts';
import type { CostBasis } from '../budget/serviceCosts.ts';
import type { TownFacts } from '../data/townFacts.ts';
import type { BudgetLinesState } from '../data/useBudgetLines.ts';
import { SourceLink } from './SourceLink.tsx';

/** The most lines that a table shows at first. A table with only a few more shows them all. */
const LINES_SHOWN_AT_FIRST = 10;
const FEWEST_LINES_HIDDEN = 3;

/** The smallest amounts that do not round to zero as whole dollars, and as a percentage to one decimal place. */
const SMALLEST_WHOLE_DOLLAR = 0.5;
const SMALLEST_PRECISE_PERCENT = 0.0005;

/** The heading of the column with each line in the measure that the bars use. */
const BASIS_HEADINGS: Record<CostBasis, string> = {
  resident: 'Per resident',
  household: 'Per household',
  student: 'Per student',
};

/** Dollars, with an amount too small to round to one dollar as "<$1", not "$0". */
function formatSmallMoney(amount: number): string {
  return amount !== 0 && Math.abs(amount) < SMALLEST_WHOLE_DOLLAR ? '<$1' : formatMoney(amount);
}

/** A share to one decimal place, because most lines are a small part of the whole. */
function formatSmallShare(share: number): string {
  return share !== 0 && Math.abs(share) < SMALLEST_PRECISE_PERCENT ? '<0.1%' : formatPercentPrecise(share);
}

type LineTableProps = {
  facts: TownFacts;
  source: LineSource;
  items: LineItem[];
  basis: CostBasis;

  /** What shares are of, in dollars for each resident, or null to show dollars rather than shares. */
  shareOf: number | null;
};

/** One budget's lines. */
function LineTable({ facts, source, items, basis, shareOf }: LineTableProps): ReactElement {
  const [isWhole, setIsWhole] = useState(false);
  const hasHiddenLines = !isWhole && items.length >= LINES_SHOWN_AT_FIRST + FEWEST_LINES_HIDDEN;
  const shown = hasHiddenLines ? items.slice(0, LINES_SHOWN_AT_FIRST) : items;

  return (
    <div className="line-items-budget">
      <table>
        <caption>{source.name}</caption>
        <thead>
          <tr>
            <th scope="col">Line</th>
            <th scope="col">Budgeted</th>
            <th scope="col">{shareOf === null ? BASIS_HEADINGS[basis] : 'Share'}</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((item, index) => (
            // Two lines can have the same label, and the order never changes.
            <tr key={index}>
              <th scope="row">{item.label}</th>
              <td>{formatSmallMoney(item.amount)}</td>
              <td>{shareOf === null ? formatSmallMoney(item.perUnit) : formatSmallShare(item.perUnit / shareOf)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {hasHiddenLines && (
        <button type="button" className="small-button" onClick={() => setIsWhole(true)}>
          Show all {items.length} lines
        </button>
      )}
      {source.townShare < 1 && basis !== 'student' && (
        <p className="note">
          Several towns share this district. {facts.place} pays {formatPercent(source.townShare)} of its cost, and only
          that part is counted in the last column.
        </p>
      )}
      <p className="source-line">
        Source:{' '}
        {source.sources.map((id) => (
          <SourceLink key={id} id={id} />
        ))}
      </p>
    </div>
  );
}

type LineItemsProps = {
  facts: TownFacts;

  /** The budgets that list the category (see `lineSourcesOf`). */
  sources: LineSource[];

  /** The town's lines, or whether they are still downloading. */
  state: BudgetLinesState;
  basis: CostBasis;
  shareOf: number | null;
};

export function LineItems({ facts, sources, state, basis, shareOf }: LineItemsProps): ReactElement {
  if (state.kind !== 'ready') {
    return (
      <p className="note" role="status">
        {state.kind === 'loading'
          ? 'Loading the budget’s lines…'
          : 'The budget’s lines could not be loaded. Reload the page to try again.'}
      </p>
    );
  }

  return (
    <>
      {sources.map((source) => (
        <LineTable
          key={source.budget}
          facts={facts}
          source={source}
          items={lineItemsOf(facts, state.lines, source, basis)}
          basis={basis}
          shareOf={shareOf}
        />
      ))}
    </>
  );
}
