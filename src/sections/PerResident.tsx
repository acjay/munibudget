/**
 * The page's main section: everything local government spends on the town's residents, per resident.
 *
 * It leads with one figure (the schools', the town's and the county's spending, divided by the town's
 * population) and a simple diagram of where that money comes from and which of the three spends it.
 * Below the diagram, a card for each body gives its own figure, and opens to show what it spends on.
 *
 * ## Design
 *
 * The first view is kept short on purpose: two kinds of property tax and the other sources on the
 * left, three bodies on the right. Detail is one click away, in the cards. The schools' card leads
 * with figures per student rather than per resident, because towns differ in how many of their
 * residents are in school: a town with fewer students spends less per resident on schools, even when
 * it spends the same on each student. It leads with what the district actually budgets per student,
 * and its detail splits that into the costs the state counts in its cost per pupil (the figure for
 * comparing districts) and the other costs.
 */

import { useEffect, useId, useRef, useState, type CSSProperties, type ReactElement, type ReactNode } from 'react';

import { BUDGET_ID, buildBudgetFlow, isResidentialLink, residentialShareOf } from '../budget/flows.ts';
import {
  APPROPRIATION_LABELS,
  formatMoney,
  formatPercent,
  LEVY_BODY_ORDER,
  SCHOOL_SPENDING_LABELS,
} from '../budget/labels.ts';
import { bodyPerResident, buildLocalFlow, propertyTaxPerResident, type SpendingBody } from '../budget/localFlow.ts';
import { groupByStateCost } from '../budget/townFigures.ts';
import { BarList } from '../charts/BarList.tsx';
import { FlowDiagram } from '../charts/FlowDiagram.tsx';
import type { ChartPart } from '../charts/types.ts';
import type { TownFacts } from '../data/townFacts.ts';
import { SourceLine } from './notes.tsx';

/**
 * The main diagram's size, in pixels. It has two columns, so it needs less width than three: room for
 * the longest source label on the left ("Tax on homes and apartments" and its amount), a short body
 * label on the right ("Schools $4,043 62%"), each with its share of the total, and the bands between.
 */
const DIAGRAM_MIN_WIDTH = 520;
const DIAGRAM_LEFT_LABEL_ROOM = 270;
const DIAGRAM_RIGHT_LABEL_ROOM = 150;

type PerResidentProps = {
  facts: TownFacts;
};

/** The sum of some lines' amounts. */
function sumOf(lines: { amount: number }[]): number {
  return lines.reduce((sum, line) => sum + line.amount, 0);
}

/** Each source once, in the order first named. */
function distinctSources(sources: string[]): string[] {
  return [...new Set(sources)];
}

/** The color of a body, matching its bands in the diagram. */
function colorOfBody(body: SpendingBody): string {
  return `var(--series-${LEVY_BODY_ORDER.indexOf(body) + 1})`;
}

type BodyCardProps = {
  body: SpendingBody;
  name: string;
  perResident: number;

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
 * A card for one body: its figure per resident and a short summary. The whole card is a button that
 * opens or closes the body's detail in the panel below the cards.
 */
function BodyCard({
  body,
  name,
  perResident,
  shareOfTotal,
  summary,
  isOpen,
  panelId,
  onToggle,
}: BodyCardProps): ReactElement {
  return (
    <button
      type="button"
      className={isOpen ? 'body-card is-open' : 'body-card'}
      style={{ '--body-color': colorOfBody(body) } as CSSProperties}
      aria-expanded={isOpen}
      aria-controls={panelId}
      onClick={onToggle}
    >
      <span className="body-card-heading">
        <span className="body-card-swatch" aria-hidden="true" />
        <span className="body-card-name">{name}</span>
      </span>
      <span className="body-card-figure">{formatMoney(perResident)}</span>
      <span className="body-card-caption">per resident, {formatPercent(shareOfTotal)} of the total</span>
      <span className="body-card-summary">{summary}</span>
      <span className="body-card-more">{isOpen ? 'Hide what it spends on' : 'Show what it spends on'}</span>
    </button>
  );
}

export function PerResident({ facts }: PerResidentProps): ReactElement {
  const residentialToggleId = useId();
  const panelId = useId();
  const [openBody, setOpenBody] = useState<SpendingBody | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  // On a phone the cards are stacked, so the panel opens below all three: bring it into view.
  useEffect(() => {
    panelRef.current?.scrollIntoView({ block: 'nearest' });
  }, [openBody]);
  const [shouldHighlightResidential, setShouldHighlightResidential] = useState(true);
  const graph = buildLocalFlow(facts);
  const population = facts.population.value;
  const schools = facts.schools;
  const budget = facts.budget;
  const total = graph.totalPerResident;
  const residentialPerResident = graph.links.filter(isResidentialLink).reduce((sum, link) => sum + link.perResident, 0);
  const qualifier = budget ? '' : 'at least ';

  const schoolsPerResident = bodyPerResident(graph, 'schools');
  const townPerResident = bodyPerResident(graph, 'town');
  const countyPerResident = bodyPerResident(graph, 'county');
  const students = schools.enrolled;
  const townGraph = budget ? buildBudgetFlow(budget, facts.taxBaseShares, population) : null;

  // The schools' spending per student, in two groups that share one scale so their bars compare.
  const schoolGroups = groupByStateCost(schools.spending);
  const schoolScaleMax = students ? Math.max(...schools.spending.map((line) => line.amount / students)) : 0;

  /** Bar rows for some of the schools' categories, per student. */
  function schoolRows(lines: typeof schools.spending): ChartPart[] {
    return lines.map((line) => ({
      key: line.category,
      amount: students ? line.amount / students : 0,
      ...SCHOOL_SPENDING_LABELS[line.category],
    }));
  }

  /** Opens a body's detail, or closes it if it is already open. */
  function toggleBody(body: SpendingBody): void {
    setOpenBody((current) => (current === body ? null : body));
  }

  return (
    <section>
      <h2>
        {facts.place} spends {qualifier}
        {formatMoney(total)} for each resident
      </h2>
      <p className="lede">
        That is the schools’, the town’s and the county’s spending on {facts.place}, divided by its{' '}
        {population.toLocaleString('en-US')} residents. Property tax pays {formatMoney(propertyTaxPerResident(graph))}{' '}
        of it, and property tax on homes and apartments alone pays{' '}
        <strong>{formatPercent(residentialPerResident / total)}</strong>.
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
        label={`Where the money ${facts.place}’s schools, town and county spend comes from, per resident`}
        shouldHighlightResidential={shouldHighlightResidential}
        minWidth={DIAGRAM_MIN_WIDTH}
        leftLabelRoom={DIAGRAM_LEFT_LABEL_ROOM}
        rightLabelRoom={DIAGRAM_RIGHT_LABEL_ROOM}
        shouldShowShares
      />

      <div className="body-cards">
        <BodyCard
          body="schools"
          name="Schools"
          perResident={schoolsPerResident}
          shareOfTotal={schoolsPerResident / total}
          summary={
            students !== null ? (
              <>
                {students.toLocaleString('en-US')} students, {formatPercent(students / population)} of residents.{' '}
                <strong>{formatMoney(schools.total / students)} per student</strong>, all costs
                {schools.costPerPupil ? `; ${formatMoney(schools.costPerPupil.value)} by the state’s measure.` : '.'}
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
          perResident={townPerResident}
          shareOfTotal={townPerResident / total}
          summary={
            budget && townGraph ? (
              <>
                Its {budget.year} budget, with the library. Property tax on homes and apartments pays{' '}
                {formatPercent(residentialShareOf(townGraph, BUDGET_ID))} of it.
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
          perResident={countyPerResident}
          shareOfTotal={countyPerResident / total}
          summary={`${facts.place}’s share of ${facts.county} County’s property tax.`}
          isOpen={openBody === 'county'}
          panelId={panelId}
          onToggle={() => toggleBody('county')}
        />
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
              {students !== null ? (
                <>
                  <p>
                    Per student, {schools.district} budgets {formatMoney(schools.total / students)} for the{' '}
                    {schools.schoolYear} school year, in all. The state’s cost per pupil, used to compare districts,
                    counts only some of it.
                  </p>
                  <h3 className="subsection">
                    Counted in the state’s cost per pupil: {formatMoney(sumOf(schoolGroups.countedByState) / students)}
                  </h3>
                  <BarList
                    label={`${schools.district}’s spending per student that the state counts, ${schools.schoolYear}`}
                    rows={schoolRows(schoolGroups.countedByState)}
                    scaleMax={schoolScaleMax}
                    formatAmount={formatMoney}
                    extraDetails={(row) => [`${formatMoney((row.amount * students) / population)} per resident`]}
                  />
                  {schools.costPerPupil && (
                    <p className="note">
                      The state’s own figure for the district is {formatMoney(schools.costPerPupil.value)}. It is worked
                      out from the state’s count of students and its own accounts, so it can differ a little from the
                      sum above.
                    </p>
                  )}
                  <h3 className="subsection">
                    Other costs: {formatMoney(sumOf(schoolGroups.leftOutByState) / students)}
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
                    extraDetails={(row) => [`${formatMoney((row.amount * students) / population)} per resident`]}
                  />
                </>
              ) : (
                <p className="note">The district’s enrollment is not collected yet.</p>
              )}
            </>
          )}
          {openBody === 'town' && (
            <>
              {budget ? (
                <>
                  <p>Per resident, the town budgets this for {budget.year}:</p>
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
                What the county spends this on (roads, parks, courts, social services and more) is not collected yet.
                The county also has other revenue, which is not counted here.
              </p>
            </>
          )}
        </div>
      )}

      <ul className="note-list">
        <li>
          The three budgets cover different years: the schools’ {schools.schoolYear} school year, and the{' '}
          {budget ? `town’s ${budget.year}` : 'town’s'} and the county’s {facts.levy.year} calendar years. That is why
          property tax here differs a little from the {formatMoney(facts.levy.total / population)} per resident levied
          in {facts.levy.year}, shown below.
        </li>
        <li>
          Property tax is split by each kind of property’s share of taxable value in {facts.taxBaseShares.year}. The
          school district’s budget counts all its funds, with money moved between them counted once.
        </li>
      </ul>

      <SourceLine
        year={`${schools.schoolYear} school year, ${budget ? budget.year : facts.levy.year} town, ${facts.levy.year} county`}
        sources={distinctSources([
          schools.source,
          ...(schools.costPerPupil ? [schools.costPerPupil.source] : []),
          budget ? budget.source : facts.levy.source,
          facts.levy.source,
          facts.taxBaseShares.source,
          `${facts.population.source}, ${facts.population.years}`,
        ])}
      />
    </section>
  );
}
