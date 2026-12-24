/**
 * The cost calculator: the reader enters what something would cost the town each year, and sees
 * what that comes to on the average home's tax bill. It answers questions such as "what would it
 * cost me to keep the park restrooms open?", given a yearly cost from a quote or the town's budget.
 * A few round amounts give a starting point; they are not the costs of anything in particular.
 */

import { useId, useState, type ChangeEvent, type ReactElement } from 'react';

import { formatMoney, formatMoneyCompact, formatMoneyWithCents } from '../budget/labels.ts';

/** Round yearly costs to start from, in dollars. */
const EXAMPLE_COSTS = [50_000, 100_000, 250_000, 1_000_000];

const MONTHS_PER_YEAR = 12;

/** Below this many dollars, amounts show their cents, so a small cost does not round to $0 or $1. */
const SHOW_CENTS_BELOW = 100;

/** An amount in dollars, with cents if it is small. */
function formatHomeCost(amount: number): string {
  return amount < SHOW_CENTS_BELOW ? formatMoneyWithCents(amount) : formatMoney(amount);
}

type CostCalculatorProps = {
  /** The fraction of a town-wide levy that the average home pays. */
  averageHomeShare: number;

  /** The year of the values that share comes from. */
  year: number;
};

export function CostCalculator({ averageHomeShare, year }: CostCalculatorProps): ReactElement {
  const inputId = useId();
  const [yearlyCost, setYearlyCost] = useState(EXAMPLE_COSTS[1]);
  const homeCost = yearlyCost * averageHomeShare;

  function handleCostChange(event: ChangeEvent<HTMLInputElement>): void {
    const cost = Number(event.target.value.replace(/[^0-9.]/g, ''));
    setYearlyCost(Number.isFinite(cost) ? cost : 0);
  }

  return (
    <div className="calculator">
      <label htmlFor={inputId}>Yearly cost to the town</label>
      <div className="calculator-input">
        <span aria-hidden="true">$</span>
        <input
          id={inputId}
          inputMode="numeric"
          value={yearlyCost.toLocaleString('en-US')}
          onChange={handleCostChange}
        />
      </div>

      <div className="calculator-examples" role="group" aria-label="Examples">
        {EXAMPLE_COSTS.map((exampleCost) => (
          <button
            key={exampleCost}
            type="button"
            aria-pressed={exampleCost === yearlyCost}
            onClick={() => setYearlyCost(exampleCost)}
          >
            {formatMoneyCompact(exampleCost)} a year
          </button>
        ))}
      </div>

      <p className="calculator-result" aria-live="polite">
        <strong>{formatHomeCost(homeCost)} a year</strong> on the average home’s tax bill, about{' '}
        {formatHomeCost(homeCost / MONTHS_PER_YEAR)} a month, if property tax paid for all of it.
      </p>
      <p className="note">
        Worked out from {year}’s figures: the average home’s tax bill over all the property tax levied. Businesses and
        apartment owners would pay their share too, by the value of their property. Under the state’s 2% cap on levy
        increases, a new cost may also mean cutting another.
      </p>
    </div>
  );
}
