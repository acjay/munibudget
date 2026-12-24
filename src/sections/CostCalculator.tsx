/**
 * The cost calculator: the reader enters what something would cost the town each year, and sees
 * what that comes to on the average home's tax bill. It answers questions such as "what would it
 * cost me to keep the park restrooms open?", with a few examples to start from.
 */

import { useId, useState, type ChangeEvent, type ReactElement } from 'react';

import { costToAverageHome } from '../budget/derive.ts';
import { formatMoney } from '../budget/labels.ts';
import type { TownYear } from '../data/types.ts';

/** A starting point for the calculator: a named yearly cost. */
type ExampleCost = {
  name: string;
  yearlyCost: number;
};

/**
 * Example costs, made up for the design like the rest of the mock data. Real ones would come from
 * the town's budget or from quotes, with their sources.
 */
const EXAMPLE_COSTS: ExampleCost[] = [
  { name: 'Staff to open, clean and lock park restrooms daily', yearlyCost: 90_000 },
  { name: 'One more police officer, with benefits', yearlyCost: 175_000 },
  { name: 'Repaving a mile of road, paid in cash', yearlyCost: 600_000 },
];

const MONTHS_PER_YEAR = 12;

type CostCalculatorProps = {
  town: TownYear;
};

export function CostCalculator({ town }: CostCalculatorProps): ReactElement {
  const inputId = useId();
  const [yearlyCost, setYearlyCost] = useState(EXAMPLE_COSTS[0].yearlyCost);
  const homeCost = costToAverageHome(town, yearlyCost);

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
        {EXAMPLE_COSTS.map((example) => (
          <button
            key={example.name}
            type="button"
            aria-pressed={example.yearlyCost === yearlyCost}
            onClick={() => setYearlyCost(example.yearlyCost)}
          >
            {example.name} <span className="calculator-example-cost">{formatMoney(example.yearlyCost)}</span>
          </button>
        ))}
      </div>

      <p className="calculator-result" aria-live="polite">
        <strong>{formatMoney(homeCost)} a year</strong> on the average home’s tax bill, about{' '}
        {formatMoney(homeCost / MONTHS_PER_YEAR)} a month, if property tax paid for all of it.
      </p>
      <p className="note">
        Businesses and apartment owners would pay their share too, by the value of their property. Under the state’s 2%
        cap on levy increases, a new cost may also mean cutting another.
      </p>
    </div>
  );
}
