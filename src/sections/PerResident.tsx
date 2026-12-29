/**
 * The page's main section: everything local government spends on the town's residents, per resident.
 *
 * It leads with one figure (what the schools, the town, the county and any special districts that
 * residents pay for spend, divided by the town's population) and a simple diagram of where that money comes from and which body spends it.
 * Below the diagram, a card for each body gives its own figure, and opens to show what it spends on.
 *
 * ## Design
 *
 * The first view is kept short on purpose: two kinds of property tax and the other sources on the
 * left, the bodies on the right. Detail is one click away, in the cards. The schools' card leads
 * with figures per student rather than per resident, because towns differ in how many of their
 * residents are in school: a town with fewer students spends less per resident on schools, even when
 * it spends the same on each student. It leads with what the district actually budgets per student,
 * and its detail splits that into the costs the state counts in its cost per pupil (the figure for
 * comparing districts) and the other costs.
 *
 * Every number in the section, including the diagram's nodes and the bars in the cards' detail, can
 * be tapped to open the metric drawer (see `MetricDrawer`).
 */

import { useEffect, useId, useRef, useState, type CSSProperties, type ReactElement, type ReactNode } from 'react';

import {
  APPROPRIATION_LABELS,
  formatMoney,
  formatMoneyCompact,
  formatPercent,
  colorOfBody,
  SCHOOL_SPENDING_LABELS,
} from '../budget/labels.ts';
import {
  bodyId,
  bodyPerResident,
  buildLocalFlow,
  FLOW_SOURCES,
  SPENDING_BODIES,
  type SpendingBody,
} from '../budget/localFlow.ts';
import { buildBudgetFlow, sourceId } from '../budget/flows.ts';
import {
  groupByStateCost,
  isMissingBudget,
  residentPaidDistricts,
  schoolDistrictsOf,
  townShareOf,
  type ResidentPaidDistrict,
} from '../budget/townFigures.ts';
import { BarList } from '../charts/BarList.tsx';
import { FlowDiagram } from '../charts/FlowDiagram.tsx';
import type { ChartPart } from '../charts/types.ts';
import {
  LAST_GRADE_OF_HIGH_SCHOOL,
  type AppropriationCategory,
  type SchoolBudget,
  type SchoolSpendingCategory,
  type TownFacts,
} from '../data/townFacts.ts';
import { useMetrics } from '../metrics/metricContext.ts';
import type { MetricId } from '../metrics/metrics.ts';
import { MetricValue } from '../metrics/MetricValue.tsx';
import { SourceLine } from './notes.tsx';

/**
 * The main diagram's size, in pixels. It has two columns, so it needs less width than three: room for
 * the longest source label on the left ("Tax on homes and apartments" and its amount), a short body
 * label on the right ("Schools $4,043 62%"), each with its share of the total, and the bands between.
 */
const DIAGRAM_MIN_WIDTH = 520;
const DIAGRAM_LEFT_LABEL_ROOM = 285;
const DIAGRAM_RIGHT_LABEL_ROOM = 150;

type PerResidentProps = {
  facts: TownFacts;
};

/** The metric a node of the main diagram stands for, from its id, e.g. `source:stateAid` → `flowSource:stateAid`. */
function metricOfNode(nodeId: string): MetricId | null {
  const source = FLOW_SOURCES.find((candidate) => sourceId(candidate) === nodeId);
  if (source) {
    return `flowSource:${source}`;
  }

  const body = SPENDING_BODIES.find((candidate) => bodyId(candidate) === nodeId);

  return body ? `body:${body}` : null;
}

/** The id of the main diagram's node that a metric stands for, if any. */
function nodeOfMetric(metric: MetricId | null): string | null {
  for (const source of FLOW_SOURCES) {
    if (metric === `flowSource:${source}`) {
      return sourceId(source);
    }
  }

  for (const body of SPENDING_BODIES) {
    if (metric === `body:${body}`) {
      return bodyId(body);
    }
  }

  return null;
}

/** The body whose detail, below the cards, is the only place on the page that has a metric; null for other metrics. */
function bodyWithDetail(metric: MetricId | null): SpendingBody | null {
  if (metric?.startsWith('townCategory:')) {
    return 'town';
  }

  const isInSchools =
    metric?.startsWith('schoolCategory:') || metric === 'schoolCountedPerStudent' || metric === 'schoolOtherPerStudent';

  return isInSchools ? 'schools' : null;
}

/** What each kind of special district in this section pays for. */
const DISTRICT_DESCRIPTIONS: Record<ResidentPaidDistrict['kind'], string> = {
  fire: 'Fire protection, run by its own board and paid for by property in the district.',
  garbage: 'Trash collection, paid for by the property it serves.',
  water: 'Water service, paid for by the property it serves.',
  other: 'A tax for one service in part of the town. The state’s records do not say which service.',
};

type DistrictSpendingProps = {
  district: SchoolBudget;
  place: string;
  population: number;
};

/**
 * What one of a town's school districts spends on, by category, per resident of the town. It is for the
 * districts that the metrics about students do not cover: a regional district, whose students are not counted
 * town by town, and a district that runs no schools, which has no students of its own.
 */
function DistrictSpending({ district, place, population }: DistrictSpendingProps): ReactElement {
  const perResident = (amount: number): number => (amount * townShareOf(district)) / population;
  const rows = district.spending.map((line) => ({
    key: line.category,
    amount: perResident(line.amount),
    ...SCHOOL_SPENDING_LABELS[line.category],
  }));

  return (
    <BarList
      label={`${district.district}’s spending per resident of ${place}, ${district.schoolYear}`}
      rows={rows}
      scaleMax={Math.max(...rows.map((row) => row.amount))}
      formatAmount={formatMoney}
    />
  );
}

type BodyCardProps = {
  body: SpendingBody;
  name: string;

  /** The body's share of all the money in the diagram. */
  shareOfTotal: number;

  /** One or two short lines under the figure, always shown. */
  summary: ReactNode;

  /** Whether this card's detail is the one open below the cards. */
  isOpen: boolean;

  /** The id of the panel the card opens, for screen readers. */
  panelId: string;
  onToggle: () => void;
};

/**
 * A card for one body: its figure per resident, which opens the metric drawer, a short summary, and a
 * button that opens or closes the body's detail in the panel below the cards.
 */
function BodyCard({ body, name, shareOfTotal, summary, isOpen, panelId, onToggle }: BodyCardProps): ReactElement {
  return (
    <div
      className={isOpen ? 'body-card is-open' : 'body-card'}
      style={{ '--body-color': colorOfBody(body) } as CSSProperties}
    >
      <span className="body-card-heading">
        <span className="body-card-swatch" aria-hidden="true" />
        <span className="body-card-name">{name}</span>
      </span>
      <span className="body-card-figure">
        <MetricValue id={`body:${body}`} />
      </span>
      <span className="body-card-caption">per resident, {formatPercent(shareOfTotal)} of the total</span>
      <span className="body-card-summary">{summary}</span>
      <button
        type="button"
        className="body-card-more"
        aria-expanded={isOpen}
        aria-controls={panelId}
        onClick={onToggle}
      >
        {isOpen ? 'Hide what it spends on' : 'Show what it spends on'}
      </button>
    </div>
  );
}

export function PerResident({ facts }: PerResidentProps): ReactElement {
  const residentialToggleId = useId();
  const panelId = useId();
  const { selected, openMetric } = useMetrics();

  // After a switch to another town, the detail that has the number in the drawer opens again.
  const [openBody, setOpenBody] = useState<SpendingBody | null>(() => bodyWithDetail(selected));
  const lastOpenBodyRef = useRef(openBody);
  const panelRef = useRef<HTMLDivElement>(null);

  // On a phone the cards are stacked, so the panel opens below them all: bring it into view. One that is open from
  // the start stays where it is, because the page then keeps the number in the drawer in place.
  useEffect(() => {
    if (lastOpenBodyRef.current === openBody) {
      return;
    }

    lastOpenBodyRef.current = openBody;
    panelRef.current?.scrollIntoView({ block: 'nearest' });
  }, [openBody]);
  const [shouldHighlightResidential, setShouldHighlightResidential] = useState(true);
  const graph = buildLocalFlow(facts);
  const population = facts.population.value;
  const schools = facts.schools;
  const budget = facts.budget;
  const total = graph.totalPerResident;
  const qualifier = isMissingBudget(facts) ? 'at least ' : '';

  const schoolsPerResident = bodyPerResident(graph, 'schools');
  const townPerResident = bodyPerResident(graph, 'town');
  const countyPerResident = bodyPerResident(graph, 'county');
  const districts = residentPaidDistricts(facts);
  const sharedDistricts = schoolDistrictsOf(facts).filter((district) => district.townShare !== null);
  const improvementDistrictCount = facts.levy.districts.filter((district) => district.kind === 'improvement').length;
  const students = schools?.enrolled ?? null;
  const schoolSpending = schools?.spending ?? [];
  const regional = facts.regionalSchools;
  const runsNoSchools = schools !== null && schools.lastGrade === null;

  // The part of the school district's costs that the town pays: all of them, unless other towns share it.
  const schoolShare = schools ? townShareOf(schools) : 1;
  const townGraph = budget ? buildBudgetFlow(budget, facts.taxBaseShares, population) : null;

  // The schools' spending per student, in two groups that share one scale so their bars compare.
  const schoolGroups = groupByStateCost(schoolSpending);
  const schoolScaleMax = students ? Math.max(...schoolSpending.map((line) => line.amount / students)) : 0;

  /** Bar rows for some of the schools' categories, per student. */
  function schoolRows(lines: typeof schoolSpending): ChartPart[] {
    return lines.map((line) => ({
      key: line.category,
      amount: students ? line.amount / students : 0,
      ...SCHOOL_SPENDING_LABELS[line.category],
    }));
  }

  // The bar rows' keys are category names; open the metric of the category that was tapped.
  const selectedSchoolCategory =
    schoolSpending.find((line) => selected === `schoolCategory:${line.category}`)?.category ?? null;
  const selectedTownCategory =
    budget?.appropriations.find((line) => selected === `townCategory:${line.category}`)?.category ?? null;

  /** Opens the metric of a school spending category, from its bar row's key. */
  function openSchoolCategory(key: string, element: HTMLElement): void {
    const category: SchoolSpendingCategory | undefined = schoolSpending.find((line) => line.category === key)?.category;
    if (category) {
      openMetric(`schoolCategory:${category}`, element);
    }
  }

  /** Opens the metric of a town spending category, from its bar row's key. */
  function openTownCategory(key: string, element: HTMLElement): void {
    const category: AppropriationCategory | undefined = budget?.appropriations.find(
      (line) => line.category === key,
    )?.category;
    if (category) {
      openMetric(`townCategory:${category}`, element);
    }
  }

  /** Opens a body's detail, or closes it if it is already open. */
  function toggleBody(body: SpendingBody): void {
    setOpenBody((current) => (current === body ? null : body));
  }

  return (
    <section>
      <h2>
        {facts.place} spends {qualifier}
        <MetricValue id="spendingPerResident" /> for each resident
      </h2>
      <p className="lede">
        That is what the schools, the town
        {districts.length > 0 ? ', the county, and special districts' : ', and the county'} spend on {facts.place},
        divided by its <MetricValue id="population" /> residents. Property tax pays{' '}
        <MetricValue id="propertyTaxPerResident" /> of it, and property tax on homes and apartments alone pays{' '}
        <strong>
          <MetricValue id="residentialShareOfSpending" />
        </strong>
        .
      </p>

      <div className="toggle">
        <input
          id={residentialToggleId}
          type="checkbox"
          checked={shouldHighlightResidential}
          onChange={(event) => setShouldHighlightResidential(event.target.checked)}
        />
        <label htmlFor={residentialToggleId}>Highlight property tax on homes and apartments</label>
      </div>
      <FlowDiagram
        graph={graph}
        label={`Where the money ${facts.place}’s local government spends comes from, per resident`}
        shouldHighlightResidential={shouldHighlightResidential}
        minWidth={DIAGRAM_MIN_WIDTH}
        leftLabelRoom={DIAGRAM_LEFT_LABEL_ROOM}
        rightLabelRoom={DIAGRAM_RIGHT_LABEL_ROOM}
        shouldShowShares
        selectedNodeId={nodeOfMetric(selected)}
        onSelectNode={(nodeId, element) => {
          const metric = metricOfNode(nodeId);
          if (metric) {
            openMetric(metric, element);
          }
        }}
      />

      <div className="body-cards">
        <BodyCard
          body="schools"
          name="Schools"
          shareOfTotal={schoolsPerResident / total}
          summary={
            !schools ? (
              'Property tax only: the school budget is not collected yet.'
            ) : runsNoSchools ? (
              `Its own district runs no schools, and pays other districts to teach its students.${regional ? ` Older students go to ${regional.district}, which is counted too.` : ''}`
            ) : students !== null ? (
              <>
                <MetricValue id="studentCount" /> students
                {schools.townShare ? (
                  ' in the whole district, which several towns share. '
                ) : regional ? (
                  ` in grades ${schools.grades}. `
                ) : (
                  <>
                    , <MetricValue id="studentShareOfResidents" /> of residents.{' '}
                  </>
                )}
                <strong>
                  <MetricValue id="schoolSpendingPerStudent" /> per student
                </strong>
                , all costs
                {schools.costPerPupil ? (
                  <>
                    ; <MetricValue id="stateCostPerPupil" /> by the state’s measure.
                  </>
                ) : (
                  '.'
                )}
                {regional && ` Older students go to ${regional.district}, which is counted too.`}
              </>
            ) : (
              `${schools.district}, ${schools.schoolYear}.`
            )
          }
          isOpen={openBody === 'schools'}
          panelId={panelId}
          onToggle={() => toggleBody('schools')}
        />

        <BodyCard
          body="town"
          name="Town"
          shareOfTotal={townPerResident / total}
          summary={
            budget && townGraph ? (
              <>
                Its {budget.year} budget{budget.introducedNote && ' as introduced'}, with the library. Property tax on
                homes and apartments pays <MetricValue id="townResidentialShare" /> of it.
              </>
            ) : (
              'Property tax only: the town’s budget line by line is not collected yet.'
            )
          }
          isOpen={openBody === 'town'}
          panelId={panelId}
          onToggle={() => toggleBody('town')}
        />

        <BodyCard
          body="county"
          name="County"
          shareOfTotal={countyPerResident / total}
          summary={`${facts.place}’s share of ${facts.county} County’s property tax${facts.levy.countyStateAid > 0 ? ', after state aid that pays part of it' : ''}.`}
          isOpen={openBody === 'county'}
          panelId={panelId}
          onToggle={() => toggleBody('county')}
        />

        {districts.length > 0 && (
          <BodyCard
            body="districts"
            name="Special districts"
            shareOfTotal={bodyPerResident(graph, 'districts') / total}
            summary="Taxes for one service, charged only in the district. The figure is averaged over the whole town."
            isOpen={openBody === 'districts'}
            panelId={panelId}
            onToggle={() => toggleBody('districts')}
          />
        )}
      </div>

      {openBody && (
        <div
          id={panelId}
          ref={panelRef}
          className="body-panel"
          style={{ '--bar': colorOfBody(openBody), '--body-color': colorOfBody(openBody) } as CSSProperties}
        >
          {openBody === 'schools' && (
            <>
              {!schools ? (
                <p className="note">
                  The school budget is not collected yet, so what it is spent on cannot be shown. The figure above is
                  the town’s school property tax alone; other revenue, such as state aid, is missing.
                </p>
              ) : runsNoSchools ? (
                <>
                  <p>
                    {schools.district} runs no schools. It pays other districts tuition to teach {facts.place}’s
                    students, so there is no cost per student of its own to show. Per resident, it budgets this for the{' '}
                    {schools.schoolYear} school year:
                  </p>
                  <DistrictSpending district={schools} place={facts.place} population={population} />
                </>
              ) : students !== null ? (
                <>
                  <p>
                    Per student, {schools.district} budgets <MetricValue id="schoolSpendingPerStudent" /> for the{' '}
                    {schools.schoolYear} school year, in all. The state’s cost per pupil, used to compare districts,
                    counts only some of it.
                  </p>
                  {!regional && (schools.lastGrade ?? 0) < LAST_GRADE_OF_HIGH_SCHOOL && (
                    <p className="note">
                      The district’s schools end at grade {schools.lastGrade}, and older students go to another
                      district’s high school. The tuition paid for them is counted here, but they are not among the
                      students, so the cost per student looks higher than in a district with a high school of its own.
                    </p>
                  )}
                  <h3 className="subsection">
                    Counted in the state’s cost per pupil: <MetricValue id="schoolCountedPerStudent" />
                  </h3>
                  <BarList
                    label={`${schools.district}’s spending per student that the state counts, ${schools.schoolYear}`}
                    rows={schoolRows(schoolGroups.countedByState)}
                    scaleMax={schoolScaleMax}
                    formatAmount={formatMoney}
                    extraDetails={(row) => [
                      `${formatMoney((row.amount * students * schoolShare) / population)} per resident`,
                    ]}
                    selectedKey={selectedSchoolCategory}
                    onSelectRow={(key, element) => openSchoolCategory(key, element)}
                  />
                  {schools.costPerPupil && (
                    <p className="note">
                      The state’s own figure for the district is <MetricValue id="stateCostPerPupil" />. It is worked
                      out from the state’s count of students and its own accounts, so it can differ from the sum above.
                    </p>
                  )}
                  <h3 className="subsection">
                    Other costs: <MetricValue id="schoolOtherPerStudent" />
                  </h3>
                  <p className="note">
                    The state leaves these out so that districts can be compared: they depend on when a district built,
                    how far its students travel, how many it places in other schools, and what grants it wins.
                  </p>
                  <BarList
                    label={`${schools.district}’s other spending per student, ${schools.schoolYear}`}
                    rows={schoolRows(schoolGroups.leftOutByState)}
                    scaleMax={schoolScaleMax}
                    formatAmount={formatMoney}
                    extraDetails={(row) => [
                      `${formatMoney((row.amount * students * schoolShare) / population)} per resident`,
                    ]}
                    selectedKey={selectedSchoolCategory}
                    onSelectRow={(key, element) => openSchoolCategory(key, element)}
                  />
                </>
              ) : (
                <p className="note">The district’s enrollment is not collected yet.</p>
              )}
              {regional && (
                <>
                  <h3 className="subsection">Older students: {regional.district}</h3>
                  <p>
                    {facts.place}’s older students go to this district, which teaches grades {regional.grades} and is
                    shared with other towns.
                    {regional.enrolled !== null &&
                      ` It budgets ${formatMoney(regional.total / regional.enrolled)} for each of its ${Math.round(regional.enrolled).toLocaleString('en-US')} students.`}{' '}
                    {regional.townShare?.value === 0
                      ? `${facts.place} paid none of its property tax levy this year, so none of its budget is counted here.`
                      : `${facts.place} pays ${formatPercent(townShareOf(regional))} of its property tax levy, and the same share of its budget is counted here. Per resident, that is:`}
                  </p>
                  {townShareOf(regional) > 0 && (
                    <DistrictSpending district={regional} place={facts.place} population={population} />
                  )}
                </>
              )}
            </>
          )}
          {openBody === 'town' && (
            <>
              {budget ? (
                <>
                  <p>Per resident, the town budgets this for {budget.year}:</p>
                  {budget.introducedNote && <p className="note">{budget.introducedNote}</p>}
                  <BarList
                    label={`${facts.place}’s town spending per resident, ${budget.year}`}
                    rows={budget.appropriations
                      .filter((line) => line.amount > 0)
                      .map((line) => ({
                        key: line.category,
                        amount: line.amount / population,
                        ...APPROPRIATION_LABELS[line.category],
                      }))}
                    scaleMax={Math.max(...budget.appropriations.map((line) => line.amount / population))}
                    formatAmount={formatMoney}
                    selectedKey={selectedTownCategory}
                    onSelectRow={(key, element) => openTownCategory(key, element)}
                  />
                </>
              ) : (
                <p className="note">
                  {facts.place}’s budget line by line is not collected yet, so what the town spends on cannot be shown.
                  The figure above is its property tax alone; its other revenue, such as state aid and fees, is missing.
                </p>
              )}
            </>
          )}
          {openBody === 'county' && (
            <>
              <p className="note">
                What the county spends this on (roads, parks, courts, social services, and more) is not collected yet.
                The county also has other revenue, which is not counted here.
                {facts.levy.countyStateAid > 0 &&
                  ` State aid pays another ${formatMoneyCompact(facts.levy.countyStateAid)} of ${facts.place}’s share of the county’s tax, so the town’s property owners do not.`}
              </p>
            </>
          )}
          {openBody === 'districts' && (
            <>
              <p>Each district’s levy in {facts.levy.year}, divided by all of the town’s residents:</p>
              <BarList
                label={`${facts.place}’s special district levies per resident, ${facts.levy.year}`}
                rows={districts.map((district) => ({
                  key: district.name,
                  name: district.name,
                  description: DISTRICT_DESCRIPTIONS[district.kind],
                  amount: district.levy / population,
                }))}
                scaleMax={Math.max(...districts.map((district) => district.levy / population))}
                formatAmount={formatMoney}
              />
              <p className="note">
                Only property in a district pays its tax, so the cost to each resident there differs from this town-wide
                average.
              </p>
            </>
          )}
        </div>
      )}

      <ul className="note-list">
        <li>
          The budgets cover different years: the schools’{' '}
          {schools ? `${schools.schoolYear} school year` : `${facts.levy.year} property tax`}, and the{' '}
          {budget ? `town’s ${budget.year}` : 'town’s'} and the county’s {facts.levy.year} calendar years. That is why
          property tax here differs a little from the {formatMoney(facts.levy.total / population)} per resident levied
          in {facts.levy.year}, shown below
          {districts.length > 0 ? ', which also leaves out the special districts.' : '.'}
        </li>
        <li>
          Property tax is split by each kind of property’s share of taxable value in {facts.taxBaseShares.year}. The
          school district’s budget counts all its funds, with money moved between them counted once.
        </li>
        {sharedDistricts.map((district) => (
          <li key={district.district}>
            {facts.place} shares {district.district} with other towns, and pays {formatPercent(townShareOf(district))}{' '}
            of its property tax levy. The same share of the district’s budget is counted here.
          </li>
        ))}
        {districts.length > 0 && (
          <li>
            The sources do not say which kinds of property pay the special districts, so that split is an estimate:
            garbage taxes by homes, and the others by each kind’s share of taxable value.
          </li>
        )}
        {improvementDistrictCount > 0 && (
          <li>
            {improvementDistrictCount === 1
              ? 'The town’s business improvement district is not counted here, because its tax appears to be paid by businesses rather than residents. It is in the total at the top of the page.'
              : 'The town’s business improvement districts are not counted here, because their taxes appear to be paid by businesses rather than residents. They are in the total at the top of the page.'}
          </li>
        )}
      </ul>

      <SourceLine
        year={`${schools ? `${schools.schoolYear} school year` : `${facts.levy.year} schools`}, ${budget ? budget.year : facts.levy.year} town, ${facts.levy.year} county`}
        sources={[
          ...schoolDistrictsOf(facts).flatMap((district) => [
            ...district.sources,
            ...(district.townShare?.sources ?? []),
            ...(district.costPerPupil?.sources ?? []),
          ]),
          ...(budget ?? facts.levy).sources,
          ...facts.levy.sources,
          ...facts.taxBaseShares.sources,
          ...facts.population.sources,
        ]}
      />
    </section>
  );
}
