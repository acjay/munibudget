/**
 * The overview's first section: a year's property tax bill, split among the schools, the town, the county and the
 * library. It starts at the average home's bill, and the reader can type their own. The bill stays in the page: it
 * is not saved, or put in the address.
 */

import { useId, useState, type ChangeEvent, type ReactElement } from 'react';

import { colorOfBody, formatMoney, formatPercent, LEVY_BODY_LABELS, LEVY_BODY_ORDER } from '../budget/labels.ts';
import { specialDistrictsLevy } from '../budget/townFigures.ts';
import type { TownFacts } from '../data/townFacts.ts';
import { MetricValue } from '../metrics/MetricValue.tsx';
import { SourceLine } from './notes.tsx';

/** The bill to start from in a town that has no average, in dollars: a round amount, not a figure about the town. */
const EXAMPLE_BILL = 10_000;

/** The largest bill that the box accepts, in dollars, so that the results fit the page. */
const LARGEST_BILL = 99_999_999;

const CENTS_PER_DOLLAR = 100;

/** The share of a bill above which one body gets most of it. */
const HALF = 0.5;

/** Each body as a phrase, e.g. "the schools". */
const BODY_PHRASES = { schools: 'the schools', town: 'the town', county: 'the county', library: 'the library' };

type TaxBillProps = {
  facts: TownFacts;
};

export function TaxBill({ facts }: TaxBillProps): ReactElement {
  const inputId = useId();
  const levy = facts.levy;
  const averageBill = facts.typicalHome.averageBill;
  const [bill, setBill] = useState(Math.round(averageBill?.value ?? EXAMPLE_BILL));

  // A body that levies nothing on the town, such as a library in a town without one, is not on its bill.
  const bodies = LEVY_BODY_ORDER.filter((body) => levy[body] > 0);
  const largest = bodies.reduce((leader, body) => (levy[body] > levy[leader] ? body : leader));
  const largestShare = levy[largest] / levy.total;

  function handleBillChange(event: ChangeEvent<HTMLInputElement>): void {
    // Cents are dropped, so that typing "13,204.50" does not become a bill a hundred times as large.
    const digits = event.target.value.split('.')[0].replace(/[^0-9]/g, '');
    setBill(Math.min(Number(digits), LARGEST_BILL));
  }

  return (
    <section>
      <h2>Where does my property tax go?</h2>
      <p className="answer">
        {bodies.length === 1 ? 'All of it goes to ' : largestShare > HALF ? 'Mostly to ' : 'The largest part goes to '}
        {BODY_PHRASES[largest]}:{' '}
        <strong>
          <MetricValue id={`levyShare:${largest}`}>{Math.round(largestShare * CENTS_PER_DOLLAR)} cents</MetricValue> of
          every dollar
        </strong>
        .
      </p>

      <label className="bill-label" htmlFor={inputId}>
        A year’s property tax bill
      </label>
      <div className="calculator-input bill-input">
        <span aria-hidden="true">$</span>
        <input
          id={inputId}
          inputMode="numeric"
          autoComplete="off"
          value={bill.toLocaleString('en-US')}
          onChange={handleBillChange}
        />
      </div>

      <div className="stacked-bar bill-bar" aria-hidden="true">
        {bodies.map((body) => (
          <span key={body} style={{ flexGrow: levy[body], background: colorOfBody(body) }} />
        ))}
      </div>
      <ul className="bill-parts">
        {bodies.map((body) => (
          <li key={body}>
            <span className="bill-part-name">
              <span className="legend-swatch" style={{ background: colorOfBody(body) }} />
              {LEVY_BODY_LABELS[body].name}
            </span>
            <span className="bill-part-amount">{formatMoney((bill * levy[body]) / levy.total)}</span>
            <MetricValue id={`levyShare:${body}`}>{formatPercent(levy[body] / levy.total)}</MetricValue>
          </li>
        ))}
      </ul>

      <p className="note">
        {averageBill ? (
          <>
            Starts at the average home’s bill for {averageBill.year}, <MetricValue id="averageHomeBill" />, split as the
            town’s {levy.year} taxes were. Type your own to see where it goes.
          </>
        ) : (
          `Starts at a round amount, because ${facts.place} has no average bill, split as the town’s ${levy.year} taxes were. Type your own to see where it goes.`
        )}{' '}
        If you rent, your landlord pays this bill, and some of it reaches you in your rent.
      </p>
      {specialDistrictsLevy(facts) > 0 && (
        <p className="note">
          Some bills here also have a special district’s tax, which is not in this split:{' '}
          {levy.districts.map((district) => district.name).join(', ')}.
        </p>
      )}
      <SourceLine year={levy.year} sources={[...levy.sources, ...(averageBill?.sources ?? [])]} />
    </section>
  );
}
