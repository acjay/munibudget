/**
 * The page's main section: everything local government spends on the town's residents, per resident.
 * It leads with one figure (the schools', the town's and the county's spending, divided by the town's
 * population), splits it among the three, and draws it as a flow from where the money comes from to
 * what each body spends it on, with the bands of property tax on housing lit.
 */

import { useId, useState, type ReactElement } from 'react';

import { formatMoney, formatPercent } from '../budget/labels.ts';
import { bodyPerResident, buildLocalFlow } from '../budget/localFlow.ts';
import { isResidentialLink } from '../budget/flows.ts';
import { FlowDiagram } from '../charts/FlowDiagram.tsx';
import type { TownFacts } from '../data/townFacts.ts';

/** Each source once, in the order first named. */
function distinctSources(sources: string[]): string[] {
  return [...new Set(sources)];
}
import { SourceLine } from './notes.tsx';

type PerResidentProps = {
  facts: TownFacts;
};

export function PerResident({ facts }: PerResidentProps): ReactElement {
  const residentialToggleId = useId();
  const [shouldHighlightResidential, setShouldHighlightResidential] = useState(true);
  const graph = buildLocalFlow(facts);
  const population = facts.population.value;
  const schools = facts.schools;
  const budget = facts.budget;

  const propertyTaxPerResident = graph.links
    .filter((link) => link.sourceId.startsWith('source:') && link.targetId.startsWith('body:'))
    .filter((link) =>
      ['source:homes', 'source:apartments', 'source:businesses', 'source:otherProperty'].includes(link.sourceId),
    )
    .reduce((sum, link) => sum + link.perResident, 0);
  const residentialPerResident = graph.links.filter(isResidentialLink).reduce((sum, link) => sum + link.perResident, 0);
  const qualifier = budget ? '' : 'at least ';

  return (
    <section>
      <h2>
        {facts.place} spends {qualifier}
        {formatMoney(graph.totalPerResident)} for each resident
      </h2>
      <p className="lede">
        That is the schools’, the town’s and the county’s spending on {facts.place}, divided by its{' '}
        {population.toLocaleString('en-US')} residents. Property tax pays {formatMoney(propertyTaxPerResident)} of it
        per resident, and property tax on homes and apartment buildings pays{' '}
        <strong>{formatPercent(residentialPerResident / graph.totalPerResident)}</strong> of all of it.
      </p>

      <div className="stat-row">
        <div>
          <p className="share-label">Schools, {schools.schoolYear}</p>
          <p className="share-value">{formatMoney(bodyPerResident(graph, 'schools'))}</p>
        </div>
        <div>
          <p className="share-label">Town, {budget ? budget.year : `${facts.levy.year}, property tax only`}</p>
          <p className="share-value">{formatMoney(bodyPerResident(graph, 'town'))}</p>
        </div>
        <div>
          <p className="share-label">County share, {facts.levy.year}</p>
          <p className="share-value">{formatMoney(bodyPerResident(graph, 'county'))}</p>
        </div>
      </div>

      <p className="note">
        On the left is where the money comes from; in the middle, who spends it; on the right, what they spend it on.
        Point at a band or a box to follow it.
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
        label={`What ${facts.place}’s schools, town and county spend per resident`}
        shouldHighlightResidential={shouldHighlightResidential}
      />

      <ul className="note-list">
        <li>
          The three budgets cover different years: the schools’ {schools.schoolYear} school year, and the{' '}
          {budget ? `town’s ${budget.year}` : 'town’s'} and the county’s {facts.levy.year} calendar years. That is why
          property tax here, {formatMoney(propertyTaxPerResident)} per resident, differs a little from the{' '}
          {formatMoney(facts.levy.total / population)} levied in {facts.levy.year}, shown below: the schools’ part is
          their {schools.schoolYear} levy.
        </li>
        <li>
          The county box is only {facts.place}’s share of county property tax. The county’s other revenue, and what it
          spends on, are not collected yet.
        </li>
        {!budget && (
          <li>
            {facts.place}’s budget line by line is not collected yet, so the town shows only its property tax. The
            town’s other revenue, such as state aid and fees, is missing, so the total is at least this much.
          </li>
        )}
        <li>
          Property tax is split by each kind of property’s share of taxable value in {facts.taxBaseShares.year}. The
          school district’s budget counts all its funds, with money moved between them counted once.
        </li>
      </ul>

      {schools.enrolled !== null && (
        <>
          <h3 className="subsection">The schools</h3>
          <div className="stat-row">
            <div>
              <p className="share-label">Students, {schools.schoolYear} estimate</p>
              <p className="share-value">{schools.enrolled.toLocaleString('en-US')}</p>
            </div>
            <div>
              <p className="share-label">School budget per student</p>
              <p className="share-value">{formatMoney(schools.total / schools.enrolled)}</p>
            </div>
            {schools.costPerPupil && (
              <div>
                <p className="share-label">The state’s cost per pupil</p>
                <p className="share-value">{formatMoney(schools.costPerPupil.value)}</p>
              </div>
            )}
          </div>
          <p className="note">
            The budget per student divides the whole school budget by the students on roll. The state’s cost per pupil
            leaves out some costs, such as transportation, debt payments and tuition for students placed elsewhere, so
            that districts can be compared fairly; it is the one to compare.
          </p>
        </>
      )}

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
