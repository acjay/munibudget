/**
 * Who lives in the town: its residents' ages, race and ethnicity, households, homes and incomes, from the
 * Census Bureau's survey, and its population at each census since 1900. Tapping a figure or a bar opens the
 * drawer that compares it between towns.
 */

import type { ReactElement } from 'react';

import { formatPercent } from '../budget/labels.ts';
import { BarList } from '../charts/BarList.tsx';
import { PopulationChart } from '../charts/PopulationChart.tsx';
import type { DemographicShare } from '../data/demographics.ts';
import type { TownFacts } from '../data/townFacts.ts';
import { useMetrics } from '../metrics/metricContext.ts';
import { DEMOGRAPHIC_LABELS } from '../metrics/metrics.ts';
import { MetricValue } from '../metrics/MetricValue.tsx';
import { NotCollected, SourceLine } from './notes.tsx';

/** The shares that each chart lists, which together make up the whole. Their order is the same for every town. */
const AGE_GROUPS: DemographicShare[] = ['under18', 'from18To24', 'from25To44', 'from45To64', 'over65'];
const RACE_GROUPS: DemographicShare[] = ['white', 'asian', 'hispanic', 'black', 'twoOrMoreRaces', 'otherRace'];
const HOUSEHOLD_GROUPS: DemographicShare[] = ['marriedCouples', 'otherFamilies', 'livingAlone', 'otherHouseholds'];

type ResidentsProps = {
  facts: TownFacts;
};

type ShareBarsProps = {
  facts: TownFacts;

  /** What the bars show, for their table and for screen readers. */
  label: string;
  shares: DemographicShare[];
};

/** A bar for each share, on a scale where the longest bar of all is the largest share. */
function ShareBars({ facts, label, shares }: ShareBarsProps): ReactElement {
  const { selected, openMetric } = useMetrics();
  const rows = shares.flatMap((share) => {
    const estimate = facts.demographics.shares[share];
    const { name, description } = DEMOGRAPHIC_LABELS[share];

    return estimate ? [{ key: share, name, amount: estimate.share, description }] : [];
  });
  if (rows.length < shares.length) {
    return <NotCollected what={label} />;
  }

  return (
    <BarList
      label={label}
      rows={rows}
      scaleMax={Math.max(...rows.map((row) => row.amount))}
      formatAmount={formatPercent}
      selectedKey={shares.find((share) => selected === `demographic:${share}`) ?? null}
      onSelectRow={(key, element) => {
        const share = shares.find((candidate) => candidate === key);
        if (share) {
          openMetric(`demographic:${share}`, element);
        }
      }}
    />
  );
}

export function Residents({ facts }: ResidentsProps): ReactElement {
  const { demographics, income } = facts;
  const history = demographics.populationHistory;
  // There is one source for each table, too many to list without being asked.
  const surveySources = [
    ...new Set([
      ...(demographics.medianAge?.sources ?? []),
      ...(demographics.householdSize?.sources ?? []),
      ...Object.values(demographics.shares).flatMap((share) => share?.sources ?? []),
      ...[income.household, income.family, income.perCapita].flatMap((figure) => figure?.sources ?? []),
    ]),
  ];
  const since2010 = history.some((count) => count.year === 2010);

  return (
    <section>
      <h2>Who lives here</h2>
      <p className="lede">
        Half of {facts.place}’s residents are younger than{' '}
        <strong>
          <MetricValue id="medianAge" />
        </strong>
        , and half are older.
      </p>
      <div className="compare-bars">
        <div>
          <h3>Age</h3>
          <ShareBars facts={facts} label={`${facts.place}’s residents by age`} shares={AGE_GROUPS} />
        </div>
        <div>
          <h3>Race and ethnicity</h3>
          <ShareBars facts={facts} label={`${facts.place}’s residents by race and ethnicity`} shares={RACE_GROUPS} />
        </div>
      </div>

      <h3 className="subsection">Households and homes</h3>
      <p className="lede">
        A household has <MetricValue id="householdSize" /> people on average.{' '}
        <MetricValue id="demographic:withChildren" /> of households include children, and{' '}
        <MetricValue id="demographic:over65LivingAlone" /> are a person 65 or older living alone. Of occupied homes,
        residents own <MetricValue id="demographic:ownerOccupied" /> and rent{' '}
        <MetricValue id="demographic:renterOccupied" />. Of all homes, <MetricValue id="demographic:vacantHomes" /> are
        vacant.
      </p>
      <ShareBars facts={facts} label={`${facts.place}’s households by kind`} shares={HOUSEHOLD_GROUPS} />

      <h3 className="subsection">Income</h3>
      <div className="stat-row">
        <div>
          <p className="share-label">Median household income</p>
          <p className="share-value">
            <MetricValue id="medianHouseholdIncome" />
          </p>
        </div>
        <div>
          <p className="share-label">Median family income</p>
          <p className="share-value">
            <MetricValue id="medianFamilyIncome" />
          </p>
        </div>
        <div>
          <p className="share-label">Income per person</p>
          <p className="share-value">
            <MetricValue id="incomePerCapita" />
          </p>
        </div>
      </div>
      <p className="lede">
        <MetricValue id="demographic:peopleInPoverty" /> of residents, and{' '}
        <MetricValue id="demographic:familiesInPoverty" /> of families, have incomes below the federal poverty level.
      </p>
      <p className="note">
        These are estimates from a survey of some residents over five years, so each has a margin of error, which is
        wider in small towns. Tap a figure to see it.
      </p>
      <details className="data-table">
        <summary>Show the {surveySources.length} Census tables these come from</summary>
        <SourceLine year={`Census ${demographics.years}`} sources={surveySources} />
      </details>

      {history.length > 0 && (
        <>
          <h3 className="subsection">Population over time</h3>
          {since2010 && (
            <p className="lede">
              {facts.place}’s population has changed by <MetricValue id="populationChange" /> since 2010.
            </p>
          )}
          <PopulationChart
            label={`${facts.place}’s population, ${history[0].year} to ${history.at(-1)!.year}`}
            counts={history}
          />
          {history.at(-1)!.kind === 'estimate' && (
            <p className="note">The lighter column is the Census Bureau’s estimate for {history.at(-1)!.year}.</p>
          )}
          <PopulationNotes facts={facts} />
          <SourceLine
            year={`${history[0].year} to ${history.at(-1)!.year}`}
            sources={history.flatMap((count) => count.sources)}
          />
        </>
      )}
    </section>
  );
}

/** What makes some of the town's counts hard to compare, such as a change of its borders, with the years of each. */
function PopulationNotes({ facts }: ResidentsProps): ReactElement | null {
  const yearsByNote = new Map<string, number[]>();
  for (const { year, note } of facts.demographics.populationHistory) {
    if (note) {
      yearsByNote.set(note, [...(yearsByNote.get(note) ?? []), year]);
    }
  }

  if (yearsByNote.size === 0) {
    return null;
  }

  return (
    <ul className="note-list">
      {[...yearsByNote].map(([note, years]) => (
        <li key={note}>
          {years.join(', ')}: {note}
        </li>
      ))}
    </ul>
  );
}
