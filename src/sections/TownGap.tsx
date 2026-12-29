/**
 * The overview's third section: why homes and apartments in the focal town pay more or less than in a town that the
 * reader picks from the compared ones, or than in all of them on average. Each step is one difference between the
 * two, drawn as a bar from a middle line, and the steps add up to the whole difference (see `explainGap`).
 *
 * A town whose budget is missing cannot be explained, because there is no telling what else it spends or receives. It
 * is grayed out if it is a compared town. If it is the focal town, the section says so in place of the steps.
 */

import { useState, type ReactElement } from 'react';

import { formatMoney } from '../budget/labels.ts';
import {
  averageCost,
  canExplainGap,
  costPerResident,
  explainGap,
  type GapFactor,
  type GapStep,
} from '../budget/townComparison.ts';
import type { TownFacts } from '../data/townFacts.ts';
import { useMetrics } from '../metrics/metricContext.ts';
import type { NumberMetricId } from '../metrics/metrics.ts';
import { MetricValue } from '../metrics/MetricValue.tsx';
import { ChoiceButtons, type Choice } from './ChoiceButtons.tsx';

/** The choice of all the compared towns' average, in place of a town's key. */
const AVERAGE_CHOICE = '(average)';

/** The fewest towns that an average is offered for. */
const FEWEST_TOWNS_TO_AVERAGE = 2;

/** The smallest difference that is not shown as zero, in dollars. */
const SMALLEST_SHOWN_DIFFERENCE = 0.5;

/** How a step is named, how it reads as the biggest reason for the gap, and the metric that compares it, if there is one. */
type FactorText = {
  name: string;

  /** The reason as a phrase, for when the factor's amount in the focal town is higher, or lower. `{place}` is its name. */
  whenHigher: string;
  whenLower: string;
  metric?: NumberMetricId;
};

const FACTOR_TEXTS: Record<GapFactor, FactorText> = {
  stateAid: {
    name: 'State aid',
    whenHigher: '{place} gets more state aid',
    whenLower: '{place} gets less state aid',
    metric: 'flowSource:stateAid',
  },
  businesses: {
    name: 'Tax on businesses and land',
    whenHigher: 'businesses and land pay more of the tax',
    whenLower: 'businesses and land pay less of the tax',
    metric: 'flowSource:nonResidential',
  },
  other: {
    name: 'Fees, savings, grants, and the rest',
    whenHigher: '{place} brings in more from fees, savings, grants, and the rest',
    whenLower: '{place} brings in less from fees, savings, grants, and the rest',
  },
  schools: {
    name: 'School spending',
    whenHigher: 'its schools cost more',
    whenLower: 'its schools cost less',
    metric: 'body:schools',
  },
  town: {
    name: 'Town spending',
    whenHigher: 'the town itself spends more',
    whenLower: 'the town itself spends less',
    metric: 'body:town',
  },
  county: {
    name: 'County tax',
    whenHigher: '{place} pays more county tax',
    whenLower: '{place} pays less county tax',
    metric: 'body:county',
  },
  districts: {
    name: 'Special districts',
    whenHigher: '{place} pays more in special district taxes',
    whenLower: '{place} pays less in special district taxes',
    metric: 'body:districts',
  },
};

/** An amount with its sign, e.g. "+$699" or "−$22". */
function formatSigned(amount: number): string {
  if (Math.abs(amount) < SMALLEST_SHOWN_DIFFERENCE) {
    return formatMoney(0);
  }

  return `${amount > 0 ? '+' : '−'}${formatMoney(Math.abs(amount))}`;
}

/** A difference in words, e.g. "$1,670 more". */
function moreOrLess(difference: number): string {
  if (Math.abs(difference) < SMALLEST_SHOWN_DIFFERENCE) {
    return 'the same';
  }

  return `${formatMoney(Math.abs(difference))} ${difference > 0 ? 'more' : 'less'}`;
}

/** A step as the reason for the gap, e.g. "Metuchen gets less state aid". */
function reasonPhrase({ factor, focalAmount, otherAmount }: GapStep, place: string): string {
  const { whenHigher, whenLower } = FACTOR_TEXTS[factor];

  return (focalAmount > otherAmount ? whenHigher : whenLower).replace('{place}', place);
}

type StepRowProps = {
  step: GapStep;

  /** The largest step's size, which fills half of the track. */
  scaleMax: number;

  /** The compared town's name, or "the average". */
  otherName: string;
};

/** One step: what differs, the two amounts, a bar to the right if homes pay more for it, and its effect. */
function StepRow({ step, scaleMax, otherName }: StepRowProps): ReactElement {
  const { name, metric } = FACTOR_TEXTS[step.factor];
  const width = `${(Math.abs(step.effect) / scaleMax) * 50}%`;

  return (
    <li className="gap-step">
      <span>
        {metric ? <MetricValue id={metric}>{name}</MetricValue> : name}
        <span className="gap-step-amounts">
          {formatMoney(step.focalAmount)} vs. {formatMoney(step.otherAmount)} in {otherName}
        </span>
      </span>
      <span className="gap-track" aria-hidden="true">
        <span className={step.effect > 0 ? 'gap-bar is-more' : 'gap-bar is-less'} style={{ width }} />
      </span>
      <span className="gap-step-effect">{formatSigned(step.effect)}</span>
    </li>
  );
}

type TownGapProps = {
  facts: TownFacts;

  /** Opens the town chooser, for a comparison without a town that can be explained. */
  onChooseTowns: () => void;
};

export function TownGap({ facts, onChooseTowns }: TownGapProps): ReactElement {
  const { compared } = useMetrics();
  const [chosen, setChosen] = useState<string | null>(null);
  const explainable = compared.filter(canExplainGap);

  if (!canExplainGap(facts) || explainable.length === 0) {
    return (
      <section>
        <h2>Why do homes here pay more or less?</h2>
        <p className="answer">
          {!canExplainGap(facts)
            ? `This needs ${facts.place}’s whole budget, which is not collected yet. Until it is, there is no telling how much of the difference comes from what the town spends, and how much from who else pays.`
            : compared.length === 0
              ? `Choose a town to see why its homes pay more or less than ${facts.place}’s.`
              : 'None of the towns chosen for comparison has its whole budget collected yet, which this needs.'}
        </p>
        {canExplainGap(facts) && (
          <button type="button" className="header-button" onClick={onChooseTowns}>
            Choose towns
          </button>
        )}
      </section>
    );
  }

  const hasAverage = explainable.length >= FEWEST_TOWNS_TO_AVERAGE;

  // The chosen town can leave the comparison, so fall back to the first one that can be explained.
  const isChosenAvailable =
    (chosen === AVERAGE_CHOICE && hasAverage) || explainable.some((candidate) => candidate.key === chosen);
  const current = isChosenAvailable && chosen !== null ? chosen : explainable[0].key;
  const town = explainable.find((candidate) => candidate.key === current);

  const choices: Choice<string>[] = [
    ...compared.map((candidate) => ({
      value: candidate.key,
      name: candidate.place,
      unavailableReason: canExplainGap(candidate) ? undefined : 'Its whole budget is not collected yet',
    })),
    ...(hasAverage ? [{ value: AVERAGE_CHOICE, name: `Average of ${explainable.length}` }] : []),
  ];

  const other = town ? costPerResident(town) : averageCost(explainable.map(costPerResident));
  const gap = explainGap(costPerResident(facts), other);
  const otherName = town ? town.place : 'the average';
  const scaleMax = Math.max(...gap.steps.map((step) => Math.abs(step.effect)), SMALLEST_SHOWN_DIFFERENCE);

  // The biggest reason is the largest step in the same direction as the gap: a larger one the other way narrows it.
  const isGapShown = Math.abs(gap.homes) >= SMALLEST_SHOWN_DIFFERENCE;
  const reason = isGapShown ? gap.steps.find((step) => step.effect > 0 === gap.homes > 0) : undefined;

  return (
    <section>
      <h2>Why do homes here pay more or less?</h2>
      <ChoiceButtons label={`Compare ${facts.place} with`} choices={choices} chosen={current} onChoose={setChosen} />
      <div aria-live="polite">
        <p className="answer">
          Homes and apartments in {facts.place} pay <strong>{moreOrLess(gap.homes)} per resident</strong>{' '}
          {isGapShown ? 'than' : 'as'} {town ? `in ${town.place}` : `the average of ${explainable.length} towns`}.
          {reason && (
            <>
              {' '}
              The biggest reason is that <strong>{reasonPhrase(reason, facts.place)}</strong>.
            </>
          )}{' '}
          The services themselves cost {moreOrLess(gap.total)}.
        </p>
      </div>
      <ul className="gap-steps">
        {gap.steps.map((step) => (
          <StepRow key={step.factor} step={step} scaleMax={scaleMax} otherName={otherName} />
        ))}
        <li className="gap-step gap-sum">
          <span>Homes and apartments pay</span>
          <span />
          <span className="gap-step-effect">{formatSigned(gap.homes)}</span>
        </li>
      </ul>
      <p className="note">
        Every amount is for each resident. Higher spending, or less money from others, leaves more for homes and
        apartments to pay. The steps add up exactly, but they do not say why a town spends more or gets less aid.
        {compared.length > explainable.length &&
          ' A town in gray cannot be compared this way yet, because its whole budget is not collected.'}
      </p>
    </section>
  );
}
