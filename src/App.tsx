/**
 * The page for one town's finances in one year, for now Metuchen with mock data. It leads with the
 * flow diagram: all of the town's money per resident, from where it comes from to what it pays for.
 * Then it answers, in order:
 *
 * 1. Where the average home's tax bill goes: schools, the town, the county and the rest.
 * 2. Who pays the property tax: homes, apartments, businesses.
 * 3. The town's own budget: where its money comes from and what it pays for, with grant-funded
 *    spending shown or set aside.
 * 4. What a new cost would come to on the average home's bill.
 */

import { useId, useState, type ReactElement } from 'react';

import { buildFlowGraph } from './budget/flows.ts';
import {
  averageBillByLevy,
  costToAverageHome,
  municipalBudget,
  residentialValueShare,
  totalOf,
} from './budget/derive.ts';
import {
  formatMoney,
  formatMoneyCompact,
  formatPercent,
  LEVY_LABELS,
  PROPERTY_CLASS_LABELS,
  REVENUE_LABELS,
  SPENDING_LABELS,
  type CategoryLabel,
} from './budget/labels.ts';
import { BarList } from './charts/BarList.tsx';
import { FlowDiagram } from './charts/FlowDiagram.tsx';
import { SegmentedBar } from './charts/SegmentedBar.tsx';
import type { ChartPart } from './charts/types.ts';
import { MOCK_METUCHEN } from './data/mock/metuchen.ts';
import type { BudgetLine } from './data/types.ts';
import { CostCalculator } from './sections/CostCalculator.tsx';

/** Budget lines as chart parts, named and described by their labels. */
function toParts<Category extends string>(
  lines: BudgetLine<Category>[],
  labels: Record<Category, CategoryLabel>,
): ChartPart[] {
  return lines.map((line) => ({ key: line.category, amount: line.amount, ...labels[line.category] }));
}

/** The amount of the first line in a category, or zero if there is none. */
function amountOf<Category extends string>(lines: BudgetLine<Category>[], category: Category): number {
  return lines.find((line) => line.category === category)?.amount ?? 0;
}

function App(): ReactElement {
  const town = MOCK_METUCHEN;
  const grantsToggleId = useId();
  const [shouldIncludeGrants, setShouldIncludeGrants] = useState(true);
  const residentialToggleId = useId();
  const [shouldHighlightResidential, setShouldHighlightResidential] = useState(true);

  const flows = buildFlowGraph(town);
  const residentialPerResident = flows.homesTaxPerResident + flows.apartmentsTaxPerResident;
  const bill = averageBillByLevy(town);
  const billTotal = totalOf(bill);
  const schoolShare = amountOf(bill, 'school') / billTotal;
  const homesShare = amountOf(town.assessedValueByClass, 'homes') / totalOf(town.assessedValueByClass);
  const budget = municipalBudget(town, shouldIncludeGrants);
  const budgetTotal = totalOf(budget.municipalSpending);
  const townResidentialShare = (amountOf(town.levies, 'municipal') * residentialValueShare(town)) / budgetTotal;

  // One scale for both budget columns, from the full budget, so bars compare across columns and
  // keep their lengths when grants are set aside.
  const budgetScaleMax = Math.max(...[...town.municipalRevenues, ...town.municipalSpending].map((line) => line.amount));

  /** A tooltip line saying what a town cost comes to on the average home's bill. */
  function perHomeDetail(part: ChartPart): string[] {
    return [
      `About ${formatMoney(costToAverageHome(town, part.amount))} a year on the average home’s bill, if property tax paid all of it`,
    ];
  }

  return (
    <main className="viz-root">
      {town.isMock && (
        <p className="mock-banner" role="note">
          <strong>Mock data.</strong> These numbers are made up to design the page. They are not {town.townName}’s
          actual budget.
        </p>
      )}

      <header>
        <p className="eyebrow">munibudget</p>
        <h1>
          {town.townName}, {town.year}
        </h1>
      </header>

      <section>
        <h2>Where the money comes from, and where it goes</h2>
        <p className="hero-label">Spent by local government each year, per resident</p>
        <p className="hero">{formatMoney(flows.totalPerResident)}</p>
        <p className="lede">
          Everything {town.townName}’s schools, town, county share, library and open space take in and spend, divided by
          its {town.population.toLocaleString('en-US')} residents. Point at a band or a box to follow it.
        </p>

        <div className="share-callout">
          <div className="share-callout-main">
            <p className="share-label">Paid by residential property tax</p>
            <p className="share-value">{formatPercent(residentialPerResident / flows.totalPerResident)}</p>
          </div>
          <div>
            <p className="share-label">Homes</p>
            <p className="share-value">{formatPercent(flows.homesTaxPerResident / flows.totalPerResident)}</p>
          </div>
          <div>
            <p className="share-label">Apartments</p>
            <p className="share-value">{formatPercent(flows.apartmentsTaxPerResident / flows.totalPerResident)}</p>
          </div>
          <div>
            <p className="share-label">Everything else</p>
            <p className="share-value">{formatPercent(1 - residentialPerResident / flows.totalPerResident)}</p>
          </div>
        </div>
        <p className="note share-note">
          Residential property tax is the tax on homes and apartment buildings: {formatMoney(residentialPerResident)}{' '}
          per resident. Apartment owners pay it, and some of it reaches tenants through rent. Everything else is tax on
          businesses and other property, state and federal aid, grants, fees and the rest.
        </p>

        <div className="toggle">
          <input
            id={residentialToggleId}
            type="checkbox"
            checked={shouldHighlightResidential}
            onChange={(event) => setShouldHighlightResidential(event.target.checked)}
          />
          <label htmlFor={residentialToggleId}>Highlight residential property tax</label>
        </div>
        <FlowDiagram
          graph={flows}
          label={`${town.townName}’s local government money`}
          shouldHighlightResidential={shouldHighlightResidential}
        />
      </section>

      <section>
        <h2>Where the average home’s tax bill goes</h2>
        <p className="hero-label">Average home’s property tax bill</p>
        <p className="hero">{formatMoney(billTotal)}</p>
        <p className="lede">
          The town sends one property tax bill, but most of it goes elsewhere: {formatPercent(schoolShare)} pays for the
          schools. The town’s own share pays for police, public works, parks and the rest of town government.
        </p>
        <SegmentedBar
          label="The average home’s tax bill"
          parts={toParts(bill, LEVY_LABELS)}
          formatAmount={formatMoney}
        />
      </section>

      <section>
        <h2>Who pays the property tax</h2>
        <p className="lede">
          Every kind of property pays the same rate, so each pays in proportion to its value. Homes hold{' '}
          {formatPercent(homesShare)} of the town’s taxable value, so they pay {formatPercent(homesShare)} of the tax. A
          town with more businesses spreads the same costs over more property.
        </p>
        <SegmentedBar
          label="Taxable property value, by kind of property"
          parts={toParts(town.assessedValueByClass, PROPERTY_CLASS_LABELS)}
          formatAmount={formatMoneyCompact}
        />
      </section>

      <section>
        <h2>The town’s budget</h2>
        <p className="lede">
          The town’s own budget is {formatMoneyCompact(budgetTotal)}, and residential property tax pays{' '}
          <strong>{formatPercent(townResidentialShare)}</strong> of it. By state law, its revenues and spending balance.
          Grants pay for specific programs; set them aside to see what the town pays for with its own money.
        </p>

        <div className="toggle">
          <input
            id={grantsToggleId}
            type="checkbox"
            checked={shouldIncludeGrants}
            onChange={(event) => setShouldIncludeGrants(event.target.checked)}
          />
          <label htmlFor={grantsToggleId}>Include grant-funded spending</label>
        </div>

        <div className="budget-columns">
          <div>
            <h3>Where the money comes from</h3>
            <BarList
              label="Municipal revenues"
              rows={toParts(budget.municipalRevenues, REVENUE_LABELS)}
              scaleMax={budgetScaleMax}
              formatAmount={formatMoneyCompact}
            />
          </div>
          <div>
            <h3>What it pays for</h3>
            <BarList
              label="Municipal spending"
              rows={toParts(budget.municipalSpending, SPENDING_LABELS)}
              scaleMax={budgetScaleMax}
              formatAmount={formatMoneyCompact}
              extraDetails={perHomeDetail}
            />
          </div>
        </div>
      </section>

      <section>
        <h2>What would it cost me?</h2>
        <p className="lede">
          Enter what something would cost the town each year to see what it comes to on the average home’s bill.
        </p>
        <CostCalculator town={town} />
      </section>
    </main>
  );
}

export default App;
