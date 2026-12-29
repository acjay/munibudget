/**
 * The overview's second section: what the services on the tax bill cost each resident, as a stacked bar for the focal
 * town and each compared town. The reader chooses whether the bars show who pays or what it pays for, and whether in
 * dollars or as shares, and can open any part of a bar to see what is in it (see `CostDetails`).
 */

import { useState, type ReactElement } from 'react';

import { colorOfBody, formatMoney } from '../budget/labels.ts';
import { SPENDING_BODIES, type SpendingBody } from '../budget/localFlow.ts';
import { costPerResident, PAYERS, type Payer } from '../budget/townComparison.ts';
import { isMissingBudget } from '../budget/townFigures.ts';
import { StackedBars, type OpenPart, type StackedPart } from '../charts/StackedBars.tsx';
import type { TownFacts } from '../data/townFacts.ts';
import { useMetrics } from '../metrics/metricContext.ts';
import { metricFor } from '../metrics/metrics.ts';
import { MetricValue } from '../metrics/MetricValue.tsx';
import { TownLink } from '../metrics/TownLink.tsx';
import { ChoiceButtons, type Choice } from './ChoiceButtons.tsx';
import { CostDetails } from './CostDetails.tsx';
import { SourceLine } from './notes.tsx';

/** What the bars split the cost by. */
type Split = 'payer' | 'body';

const SPLIT_CHOICES: Choice<Split>[] = [
  { value: 'payer', name: 'Who pays' },
  { value: 'body', name: 'What it pays for' },
];

/** What the bars measure. */
type Measure = 'dollars' | 'shares';

const MEASURE_CHOICES: Choice<Measure>[] = [
  { value: 'dollars', name: 'Dollars per resident' },
  { value: 'shares', name: 'Share of the total' },
];

const PAYER_PARTS: Record<Payer, Omit<StackedPart, 'key'>> = {
  homes: {
    name: 'Homes and apartments',
    color: 'var(--series-1)',
    description: 'Property tax on houses, condominiums and apartment buildings.',
  },
  businesses: {
    name: 'Businesses and land',
    color: 'var(--series-2)',
    description: 'Property tax on commercial and industrial property, vacant land and farms.',
  },
  stateAid: { name: 'State aid', color: 'var(--series-3)', description: 'Formula aid to the schools and the town.' },
  other: {
    name: 'Fees, savings, grants and the rest',
    color: 'var(--series-4)',
    description: 'Fees and permits, money left from past years, grants, payments in lieu of taxes and other revenue.',
  },
};

const BODY_PARTS: Record<SpendingBody, Omit<StackedPart, 'key'>> = {
  schools: { name: 'Schools', color: colorOfBody('schools'), description: 'The school budget, or its property tax.' },
  town: {
    name: 'Town, with library',
    color: colorOfBody('town'),
    description: 'The town’s budget, or its property tax.',
  },
  county: { name: 'County', color: colorOfBody('county'), description: 'The town’s share of county property tax.' },

  // Beside the county's green, the districts' usual pink looks the same to some color-blind readers, so they
  // take the library's yellow here, where the library is part of the town.
  districts: {
    name: 'Special districts',
    color: colorOfBody('library'),
    description: 'Taxes for one service, such as fire protection, charged only in the district.',
  },
};

type WhoPaysProps = {
  facts: TownFacts;
};

export function WhoPays({ facts }: WhoPaysProps): ReactElement {
  const { compared } = useMetrics();
  const [split, setSplit] = useState<Split>('payer');
  const [measure, setMeasure] = useState<Measure>('dollars');
  const [openPart, setOpenPart] = useState<OpenPart | null>(null);
  const isMinimum = isMissingBudget(facts);
  const towns = [facts, ...compared];
  const spending = metricFor('spendingPerResident').read(facts);

  const parts: StackedPart[] =
    split === 'payer'
      ? PAYERS.map((payer) => ({ key: payer, ...PAYER_PARTS[payer] }))
      : SPENDING_BODIES.map((body) => ({ key: body, ...BODY_PARTS[body] }));

  const rows = towns.map((town) => {
    const cost = costPerResident(town);

    return {
      key: town.key,
      name: town.place,
      heading: <TownLink town={town} />,
      isFocal: town === facts,
      totalText: `${isMissingBudget(town) ? 'at least ' : ''}${formatMoney(cost.total)}`,
      amounts: split === 'payer' ? cost.byPayer : cost.byBody,
    };
  });

  // The open part's town can leave the comparison, which closes it.
  const openTown = towns.find((town) => town.key === openPart?.row);
  const openKey = [...PAYERS, ...SPENDING_BODIES].find((key) => key === openPart?.part);

  /** Changes what the bars are split by, which leaves the open part behind. */
  function changeSplit(newSplit: Split): void {
    setSplit(newSplit);
    setOpenPart(null);
  }

  return (
    <section>
      <h2>Who else pays for those services?</h2>
      <p className="answer">
        The services on that bill cost {isMinimum && 'at least '}
        <strong>
          <MetricValue id="spendingPerResident" /> for each resident
        </strong>{' '}
        a year.{' '}
        {isMinimum ? (
          `That is a minimum, because ${facts.place}’s own budget is not collected yet, and only its property tax is counted.`
        ) : (
          <>
            Homes and apartments pay{' '}
            <strong>
              <MetricValue id="residentialShareOfSpending" />
            </strong>{' '}
            of it. The rest comes from businesses, the state, fees and savings.
          </>
        )}
      </p>

      <div className="choice-rows">
        <ChoiceButtons label="Split the bars by" choices={SPLIT_CHOICES} chosen={split} onChoose={changeSplit} />
        <ChoiceButtons label="Measure in" choices={MEASURE_CHOICES} chosen={measure} onChoose={setMeasure} />
      </div>
      <p className="note stacked-hint">Tap a part of any bar to see what is in it.</p>
      <StackedBars
        label={
          split === 'payer'
            ? 'Who pays for local services, for each resident'
            : 'What each body spends, for each resident'
        }
        parts={parts}
        rows={rows}
        formatAmount={formatMoney}
        shouldShowShares={measure === 'shares'}
        openPart={openPart}
        onOpenPart={setOpenPart}
        details={
          openTown &&
          openKey && (
            <CostDetails
              facts={openTown}
              part={openKey}
              partName={parts.find((part) => part.key === openKey)?.name ?? ''}
              others={towns.filter((town) => town !== openTown)}
              shouldShowShares={measure === 'shares'}
            />
          )
        }
      />

      <p className="note">
        Schools and towns count their whole budgets, whoever pays for them. The county and special districts count only
        the property tax that the town pays them, because their whole budgets are not collected yet.
        {towns.some(isMissingBudget) &&
          ' A town marked “at least” counts only property tax for a budget that is not collected, so its real total is higher.'}
      </p>
      {spending && <SourceLine year={spending.year} sources={spending.sources} />}
    </section>
  );
}
