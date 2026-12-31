/**
 * The overview's section on what local services cost and who pays for them, as a stacked bar for the focal town and each
 * compared town. The reader chooses the services: all of them, or only the schools', the town's or the county's. Then
 * they choose whether the bars show who pays or what it pays for, and the measure: dollars for each resident or household,
 * dollars for each student for the schools, or shares. Any part of a bar can be opened to see what is in it, down to the
 * lines of the budgets (see `CostDetails`). The page's address
 * keeps the choices (see `costView.ts`).
 */

import { useState, type ReactElement, type ReactNode } from 'react';

import { colorOfBody, formatMoney } from '../budget/labels.ts';
import { SPENDING_BODIES, type SpendingBody } from '../budget/localFlow.ts';
import {
  BODY_PART_LABELS,
  isMinimumCost,
  PAYER_LABELS,
  serviceCost,
  UNKNOWN_USE,
  USE_GROUPS,
  type CostBasis,
  type ServiceCost,
  type ServiceScope,
} from '../budget/serviceCosts.ts';
import { PAYERS, type Payer } from '../budget/townComparison.ts';
import { StackedBars, type OpenPart, type StackedPart } from '../charts/StackedBars.tsx';
import type { CostSplit, CostView } from '../costView.ts';
import type { TownFacts } from '../data/townFacts.ts';
import { totalMetricId, type CostMeasure } from '../metrics/costMetrics.ts';
import { useMetrics } from '../metrics/metricContext.ts';
import { hasManyInGroupQuarters, readMetric, type NumberMetricId } from '../metrics/metrics.ts';
import { MetricValue } from '../metrics/MetricValue.tsx';
import { TownLink } from '../metrics/TownLink.tsx';
import { HouseholdNotice } from './HouseholdNotice.tsx';
import { ChoiceButtons, type Choice } from './ChoiceButtons.tsx';
import { CostDetails } from './CostDetails.tsx';
import { SourceLine } from './notes.tsx';

const SCOPE_CHOICES: Choice<ServiceScope>[] = [
  { value: 'all', name: 'All services' },
  { value: 'schools', name: 'Schools' },
  { value: 'town', name: 'Town' },
  { value: 'county', name: 'County' },
];

const SPLIT_CHOICES: Choice<CostSplit>[] = [
  { value: 'payer', name: 'Who pays' },
  { value: 'use', name: 'What it pays for' },
];

const RESIDENT_CHOICE: Choice<CostMeasure> = { value: 'resident', name: 'Per resident' };
const HOUSEHOLD_CHOICE: Choice<CostMeasure> = { value: 'household', name: 'Per household' };
const STUDENT_CHOICE: Choice<CostMeasure> = { value: 'student', name: 'Per student' };
const SHARE_CHOICE: Choice<CostMeasure> = { value: 'share', name: 'Share' };

const PAYER_COLORS: Record<Payer, string> = {
  homes: 'var(--series-1)',
  businesses: 'var(--series-2)',
  stateAid: 'var(--series-3)',
  other: 'var(--series-4)',
};

const BODY_COLORS: Record<SpendingBody, string> = {
  schools: colorOfBody('schools'),
  town: colorOfBody('town'),
  county: colorOfBody('county'),

  // Beside the county's green, the districts' usual pink looks the same to some color-blind readers, so they
  // take the library's yellow here, where the library is part of the town.
  districts: colorOfBody('library'),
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
    return SPENDING_BODIES.map((body) => ({ key: body, ...BODY_PART_LABELS[body], color: BODY_COLORS[body] }));
  }

  return USE_GROUPS[scope].map(({ key, name, description }, index) => ({
    key,
    name,
    description,
    color: GRAY_GROUPS[key] ?? GROUP_COLORS[index],
  }));
}

/** The answer to the section's question, for the services that the reader chose. */
function Answer({ facts, scope, basis }: { facts: TownFacts; scope: ServiceScope; basis: CostBasis }): ReactElement {
  const isMinimum = isMinimumCost(facts, scope);

  // The schools' answer gives the cost for each student beside the cost for each resident.
  const statedBasis = basis === 'household' ? 'household' : 'resident';
  const cost = (
    <strong>
      <MetricValue id={totalMetricId(scope, statedBasis)} /> for each {statedBasis}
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

const HOUSEHOLD_NOTE =
  'A household is everyone who lives in one home. This spreads the whole cost over the town’s households, so it is not what a household pays.';

type WhoPaysProps = {
  facts: TownFacts;

  /** What the reader chose to see. */
  view: CostView;
  onChangeView: (view: CostView) => void;
};

export function WhoPays({ facts, view, onChangeView }: WhoPaysProps): ReactElement {
  const { compared } = useMetrics();
  const { scope, split, measure } = view;
  const [openPart, setOpenPart] = useState<OpenPart | null>(null);
  const towns = [facts, ...compared];

  // Only the schools have costs per student, so another service falls back to costs per resident.
  const hasStudentCosts = scope === 'schools' && towns.some((town) => serviceCost(town, 'schools', 'student'));
  const basis: CostBasis = measure === 'household' || (measure === 'student' && hasStudentCosts) ? measure : 'resident';
  const shouldShowShares = measure === 'share';
  const provenance =
    readMetric(totalMetricId(scope, basis), facts) ?? readMetric(totalMetricId(scope, 'resident'), facts);
  const measureChoices = [
    RESIDENT_CHOICE,
    HOUSEHOLD_CHOICE,
    ...(hasStudentCosts ? [STUDENT_CHOICE] : []),
    SHARE_CHOICE,
  ];

  const parts: StackedPart[] =
    split === 'payer'
      ? PAYERS.map((payer) => ({ key: payer, ...PAYER_LABELS[payer], color: PAYER_COLORS[payer] }))
      : partsByUse(scope);

  /** A bar's total in words, for the table. */
  function totalText(town: TownFacts, cost: ServiceCost | null): string {
    if (!cost) {
      return 'no schools of its own';
    }

    return `${isMinimumCost(town, scope) ? 'at least ' : ''}${formatMoney(cost.total)}`;
  }

  /** A bar's total as the page shows it, which opens the drawer. */
  function totalOf(town: TownFacts, cost: ServiceCost | null): ReactNode {
    return cost ? (
      <>
        {isMinimumCost(town, scope) && 'at least '}
        <MetricValue id={totalMetricId(scope, basis)} town={town} />
      </>
    ) : (
      totalText(town, cost)
    );
  }

  const rows = towns.map((town) => {
    const cost = serviceCost(town, scope, basis);

    return {
      key: town.key,
      name: town.place,
      heading: <TownLink town={town} />,
      isFocal: town === facts,
      total: totalOf(town, cost),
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

  // The towns whose costs per household look high. Shares are the same whatever the cost is divided by.
  const unusualTowns = basis === 'household' ? towns.filter(hasManyInGroupQuarters) : [];

  /** Changes what the bars show, which leaves the open part behind. */
  function changeScope(newScope: ServiceScope): void {
    onChangeView({ ...view, scope: newScope });
    setOpenPart(null);
  }

  /** Changes what the bars are split by, which leaves the open part behind. */
  function changeSplit(newSplit: CostSplit): void {
    onChangeView({ ...view, split: newSplit });
    setOpenPart(null);
  }

  return (
    <section>
      <h2>What do local services cost, and who pays?</h2>
      <ChoiceButtons label="Services" choices={SCOPE_CHOICES} chosen={scope} onChoose={changeScope} />
      <div aria-live="polite">
        <Answer facts={facts} scope={scope} basis={basis} />
      </div>

      <div className="choice-rows">
        <ChoiceButtons label="Split the bars by" choices={SPLIT_CHOICES} chosen={split} onChoose={changeSplit} />
        <ChoiceButtons
          label="Measure in"
          choices={measureChoices}
          chosen={shouldShowShares ? 'share' : basis}
          onChoose={(newMeasure) => onChangeView({ ...view, measure: newMeasure })}
        />
      </div>
      <div aria-live="polite">{unusualTowns.length > 0 && <HouseholdNotice towns={unusualTowns} />}</div>
      <p className="note stacked-hint">
        Tap a part of any bar to see what is in it, then a category’s name for its lines in the budget. Tap an
        underlined number to compare towns and see where it comes from.
      </p>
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
              key={`${openTown.key} ${openedPart.key}`}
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
        {basis === 'household' && ` ${HOUSEHOLD_NOTE}`}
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
