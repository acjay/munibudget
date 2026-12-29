/**
 * The overview's first section: a year's property tax bill, split among the schools, the town, the county and the
 * library. It shows the average home's bill. A small button beside the amount lets the reader type their own, which
 * changes only this section, and stays in the page: it is not saved, or put in the address.
 */

import { useId, useRef, useState, type ChangeEvent, type FormEvent, type ReactElement } from 'react';
import { flushSync } from 'react-dom';

import { colorOfBody, formatMoney, formatPercent, LEVY_BODY_LABELS, LEVY_BODY_ORDER } from '../budget/labels.ts';
import { specialDistrictsLevy } from '../budget/townFigures.ts';
import type { TownFacts } from '../data/townFacts.ts';
import { MetricValue } from '../metrics/MetricValue.tsx';
import { SourceLine } from './notes.tsx';

/** The bill to show for a town that has no average, in dollars: a round amount, not a figure about the town. */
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
  const inputRef = useRef<HTMLInputElement>(null);
  const editButtonRef = useRef<HTMLButtonElement>(null);

  // The bill that the reader typed, or null to show the average one.
  const [ownBill, setOwnBill] = useState<number | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const startingBill = Math.round(averageBill?.value ?? EXAMPLE_BILL);
  const bill = ownBill ?? startingBill;

  // A body that levies nothing on the town, such as a library in a town without one, is not on its bill.
  const bodies = LEVY_BODY_ORDER.filter((body) => levy[body] > 0);
  const largest = bodies.reduce((leader, body) => (levy[body] > levy[leader] ? body : leader));
  const largestShare = levy[largest] / levy.total;

  function handleBillChange(event: ChangeEvent<HTMLInputElement>): void {
    // Cents are dropped, so that typing "13,204.50" does not become a bill a hundred times as large.
    const digits = event.target.value.split('.')[0].replace(/[^0-9]/g, '');
    setOwnBill(Math.min(Number(digits), LARGEST_BILL));
  }

  /** Shows the box, with the amount selected so that typing replaces it. */
  function startEditing(): void {
    flushSync(() => setIsEditing(true));
    inputRef.current?.select();
  }

  /** Hides the box and returns keyboard focus to the button that showed it. An empty bill goes back to the average. */
  function stopEditing(newBill: number | null): void {
    flushSync(() => {
      setOwnBill(newBill || null);
      setIsEditing(false);
    });
    editButtonRef.current?.focus();
  }

  function handleSubmit(event: FormEvent): void {
    event.preventDefault();
    stopEditing(ownBill);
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

      {isEditing ? (
        <form onSubmit={handleSubmit}>
          <label className="bill-label" htmlFor={inputId}>
            Your property tax bill for a year
          </label>
          <div className="bill-amount">
            <div className="calculator-input bill-input">
              <span aria-hidden="true">$</span>
              <input
                id={inputId}
                ref={inputRef}
                inputMode="numeric"
                autoComplete="off"
                value={bill.toLocaleString('en-US')}
                onChange={handleBillChange}
              />
            </div>
            <button type="submit" className="small-button">
              Done
            </button>
          </div>
        </form>
      ) : (
        <>
          <p className="bill-label">
            {ownBill !== null
              ? 'Your bill'
              : averageBill
                ? `The average home’s bill in ${averageBill.year}`
                : 'An example bill'}
          </p>
          <div className="bill-amount">
            <span className="bill-total">
              {ownBill === null && averageBill ? <MetricValue id="averageHomeBill" /> : formatMoney(bill)}
            </span>
            <button
              type="button"
              ref={editButtonRef}
              className="small-button"
              aria-label="Edit the bill, to enter your own"
              onClick={startEditing}
            >
              Edit
            </button>
            {ownBill !== null && (
              <button type="button" className="small-button" onClick={() => stopEditing(null)}>
                {averageBill ? 'Use average' : 'Use example'}
              </button>
            )}
          </div>
        </>
      )}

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
        Split as the town’s {levy.year} taxes were.{' '}
        {!averageBill && `The amount is only an example, because ${facts.place} has no average bill. `}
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
