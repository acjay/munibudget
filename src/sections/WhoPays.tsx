/**
 * The overview's section on what local services cost and who pays for them, as a stacked bar for the focal town and each
 * compared town. The reader chooses the services: all of them, or only the schools', the town's or the county's. Then
 * they choose whether the bars show who pays or what it pays for, and the measure: dollars for each resident, dollars for
 * each student for the schools, or shares. Any part of a bar can be opened to see what is in it (see `CostDetails`).
 */

import { useState, type ReactElement } from 'react';

import { colorOfBody, formatMoney } from '../budget/labels.ts';
import { SPENDING_BODIES, type SpendingBody } from '../budget/localFlow.ts';
import {
  isMinimumCost,
  serviceCost,
  UNKNOWN_USE,
  USE_GROUPS,
  type CostBasis,
  type ServiceCost,
  type ServiceScope,
} from '../budget/serviceCosts.ts';
import { PAYERS, type Payer } from '../budget/townComparison.ts';
import { StackedBars, type OpenPart, type StackedPart } from '../charts/StackedBars.tsx';
import type { TownFacts } from '../data/townFacts.ts';
import { useMetrics } from '../metrics/metricContext.ts';
import { readMetric, type NumberMetricId } from '../metrics/metrics.ts';
import { MetricValue } from '../metrics/MetricValue.tsx';
import { TownLink } from '../metrics/TownLink.tsx';
import { ChoiceButtons, type Choice } from './ChoiceButtons.tsx';
import { CostDetails } from './CostDetails.tsx';
import { SourceLine } from './notes.tsx';

const SCOPE_CHOICES: Choice<ServiceScope>[] = [
  { value: 'all', name: 'All services' },
  { value: 'schools', name: 'Schools' },
  { value: 'town', name: 'Town' },
  { value: 'county', name: 'County' },
];

/** The metric for what each service costs a resident, whose years and sources the section names. */
const SCOPE_METRICS: Record<ServiceScope, NumberMetricId> = {
  all: 'spendingPerResident',
  schools: 'body:schools',
  town: 'body:town',
  county: 'body:county',
};

/** What the bars split the cost by. */
type Split = 'payer' | 'use';

const SPLIT_CHOICES: Choice<Split>[] = [
  { value: 'payer', name: 'Who pays' },
  { value: 'use', name: 'What it pays for' },
];

/** What the bars measure. */
type Measure = CostBasis | 'share';

const RESIDENT_CHOICE: Choice<Measure> = { value: 'resident', name: 'Per resident' };
const STUDENT_CHOICE: Choice<Measure> = { value: 'student', name: 'Per student' };
const SHARE_CHOICE: Choice<Measure> = { value: 'share', name: 'Share' };

const PAYER_PARTS: Record<Payer, Omit<StackedPart, 'key'>> = {
  homes: {
    name: 'Homes and apartments',
    color: 'var(--series-1)',
    description: 'Property tax on houses, condominiums, and apartment buildings.',
  },
  businesses: {
    name: 'Businesses and land',
    color: 'var(--series-2)',
    description: 'Property tax on commercial and industrial property, vacant land, and farms.',
  },
  stateAid: { name: 'State aid', color: 'var(--series-3)', description: 'Formula aid to the schools and the town.' },
  other: {
    name: 'Fees, savings, grants, and the rest',
    color: 'var(--series-4)',
    description: 'Fees and permits, money left from past years, grants, payments in lieu of taxes, and other revenue.',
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

/** The colors of a body's groups of spending, in order. The last two groups have grays (see `partsByUse`). */
const GROUP_COLORS = [1, 2, 3, 4, 5].map((slot) => `var(--series-${slot})`);

/** The groups that say little about what the money is for, in grays, so that the colors go to those that do. */
const GRAY_GROUPS: Record<string, string> = {
  rest: 'var(--part-rest)',
  passedOn: 'var(--part-unknown)',
  [UNKNOWN_USE]: 'var(--part-unknown)',
};

/** The parts that a service's cost splits into by what it pays for. */
function partsByUse(scope: ServiceScope): StackedPart[] {
  if (scope === 'all') {
    return SPENDING_BODIES.map((body) => ({ key: body, ...BODY_PARTS[body] }));
  }

  return USE_GROUPS[scope].map(({ key, name, description }, index) => ({
    key,
    name,
    description,
    color: GRAY_GROUPS[key] ?? GROUP_COLORS[index],
  }));
}

/** The answer to the section's question, for the services that the reader chose. */
function Answer({ facts, scope }: { facts: TownFacts; scope: ServiceScope }): ReactElement {
  const isMinimum = isMinimumCost(facts, scope);
  const cost = (
    <strong>
      <MetricValue id={SCOPE_METRICS[scope]} /> for each resident
    </strong>
  );
  const homesShare = (id: NumberMetricId): ReactElement => (
    <>
      Homes and apartments pay{' '}
      <strong>
        <MetricValue id={id} />
      </strong>{' '}
      of it.
    </>
  );
  const minimumNote = `That is a minimum, because ${facts.place}’s own budget is not collected yet, and only its property tax is counted.`;

  switch (scope) {
    case 'all':
      return (
        <p className="answer">
          The services on that bill cost {isMinimum && 'at least '}
          {cost} a year.{' '}
          {isMinimum ? (
            minimumNote
          ) : (
            <>
              {homesShare('residentialShareOfSpending')} The rest comes from businesses, the state, fees, and savings.
            </>
          )}
        </p>
      );
    case 'schools':
      return (
        <p className="answer">
          {readMetric('schoolSpendingPerStudent', facts) ? (
            <>
              {facts.place}’s schools cost {cost} a year, or{' '}
              <strong>
                <MetricValue id="schoolSpendingPerStudent" /> for each student
              </strong>
              {facts.regionalSchools && ' in its own district'}.{' '}
            </>
          ) : (
            <>
              {facts.place} runs no schools of its own. What it pays for its students comes to {cost} a year.{' '}
            </>
          )}
          {homesShare('schoolsResidentialShare')}
        </p>
      );
    case 'town':
      return (
        <p className="answer">
          {facts.place}’s own government, with its library, costs {isMinimum && 'at least '}
          {cost} a year. {isMinimum ? minimumNote : homesShare('townResidentialShare')}
        </p>
      );
    case 'county':
      return (
        <p className="answer">
          {facts.place} pays {facts.county} County {cost} a year in property tax. {homesShare('housingShareOfTaxBase')}
        </p>
      );
  }
}

/** What the bars count, for the services that the reader chose. */
const SCOPE_NOTES: Record<ServiceScope, string> = {
  all: 'Schools and towns count their whole budgets, whoever pays for them. The county and special districts count only the property tax that the town pays them, because their whole budgets are not collected yet.',
  schools:
    'This counts the school district’s whole budget, or the town’s share of it if several towns share a district. A town whose older students go to a regional district counts both.',
  town: 'This counts the town’s whole budget, with its library, whoever pays for it.',
  county:
    'This counts only the property tax that the town pays the county, because the county’s whole budget is not collected yet. The county also has state aid, fees, and other revenue.',
};

const STUDENT_NOTE =
  'This is the whole budget of the town’s own school district, divided by its students. It includes costs that the state leaves out of its cost per pupil, such as debt payments and buses.';

type WhoPaysProps = {
  facts: TownFacts;
};

export function WhoPays({ facts }: WhoPaysProps): ReactElement {
  const { compared } = useMetrics();
  const [scope, setScope] = useState<ServiceScope>('all');
  const [split, setSplit] = useState<Split>('payer');
  const [measure, setMeasure] = useState<Measure>('resident');
  const [openPart, setOpenPart] = useState<OpenPart | null>(null);
  const towns = [facts, ...compared];

  // Only the schools have costs per student, so another service falls back to costs per resident.
  const hasStudentCosts = scope === 'schools' && towns.some((town) => serviceCost(town, 'schools', 'student'));
  const basis: CostBasis = measure === 'student' && hasStudentCosts ? 'student' : 'resident';
  const shouldShowShares = measure === 'share';
  const provenance =
    (basis === 'student' ? readMetric('schoolSpendingPerStudent', facts) : null) ??
    readMetric(SCOPE_METRICS[scope], facts);
  const measureChoices = [RESIDENT_CHOICE, ...(hasStudentCosts ? [STUDENT_CHOICE] : []), SHARE_CHOICE];

  const parts: StackedPart[] =
    split === 'payer' ? PAYERS.map((payer) => ({ key: payer, ...PAYER_PARTS[payer] })) : partsByUse(scope);

  /** A bar's total in words. */
  function totalText(town: TownFacts, cost: ServiceCost | null): string {
    if (!cost) {
      return 'no schools of its own';
    }

    return `${isMinimumCost(town, scope) ? 'at least ' : ''}${formatMoney(cost.total)}`;
  }

  const rows = towns.map((town) => {
    const cost = serviceCost(town, scope, basis);

    return {
      key: town.key,
      name: town.place,
      heading: <TownLink town={town} />,
      isFocal: town === facts,
      totalText: totalText(town, cost),
      amounts: (split === 'payer' ? cost?.byPayer : cost?.byUse) ?? {},
    };
  });

  // The open part's town can leave the comparison, or have no such part once the page switches towns, which closes it.
  const openTown = towns.find((town) => town.key === openPart?.row);
  const openedPart = parts.find((part) => part.key === openPart?.part);

  // How the costs per student of some towns differ from the others.
  const studentCaveats =
    basis === 'student'
      ? towns.flatMap((town) => {
          const caveat = readMetric('schoolSpendingPerStudent', town)?.caveat;

          return caveat ? [{ town, caveat }] : [];
        })
      : [];

  /** Changes what the bars show, which leaves the open part behind. */
  function changeScope(newScope: ServiceScope): void {
    setScope(newScope);
    setOpenPart(null);
  }

  /** Changes what the bars are split by, which leaves the open part behind. */
  function changeSplit(newSplit: Split): void {
    setSplit(newSplit);
    setOpenPart(null);
  }

  return (
    <section>
      <h2>What do local services cost, and who pays?</h2>
      <ChoiceButtons label="Services" choices={SCOPE_CHOICES} chosen={scope} onChoose={changeScope} />
      <div aria-live="polite">
        <Answer facts={facts} scope={scope} />
      </div>

      <div className="choice-rows">
        <ChoiceButtons label="Split the bars by" choices={SPLIT_CHOICES} chosen={split} onChoose={changeSplit} />
        <ChoiceButtons
          label="Measure in"
          choices={measureChoices}
          chosen={shouldShowShares ? 'share' : basis}
          onChoose={setMeasure}
        />
      </div>
      <p className="note stacked-hint">Tap a part of any bar to see what is in it.</p>
      <StackedBars
        label={`${split === 'payer' ? 'Who pays' : 'What it pays for'}: ${SCOPE_CHOICES.find(({ value }) => value === scope)?.name}, for each ${basis}`}
        parts={parts}
        rows={rows}
        formatAmount={formatMoney}
        shouldShowShares={shouldShowShares}
        openPart={openPart}
        onOpenPart={setOpenPart}
        details={
          openTown &&
          openedPart && (
            <CostDetails
              facts={openTown}
              scope={scope}
              basis={basis}
              part={openedPart.key}
              partName={openedPart.name}
              others={towns.filter((town) => town !== openTown)}
              shouldShowShares={shouldShowShares}
            />
          )
        }
      />

      <p className="note">
        {basis === 'student' ? STUDENT_NOTE : SCOPE_NOTES[scope]}
        {towns.some((town) => isMinimumCost(town, scope)) &&
          ' A town marked “at least” counts only property tax for a budget that is not collected, so its real total is higher.'}
      </p>
      {studentCaveats.length > 0 && (
        <ul className="note-list">
          {studentCaveats.map(({ town, caveat }) => (
            <li key={town.key}>
              {town.place}: {caveat}
            </li>
          ))}
        </ul>
      )}
      {provenance && <SourceLine year={provenance.year} sources={provenance.sources} />}
    </section>
  );
}
