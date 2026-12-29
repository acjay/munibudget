/**
 * The metrics for the numbers in the overview's stacked bars (see `WhoPays`): what one part of a service's cost comes to,
 * or one of the things that the part is made of. Each has an id, so that a reader can open it in the drawer like any
 * other number.
 *
 * A `CostFigure` says which number is meant, and `costMetricId` gives the id of its metric. Many are figures that
 * the site already compares elsewhere, such as what each resident pays for police, so those share the existing metric.
 * The rest have an id such as `cost:schools:student:homes`, which `costFigureOf` reads back. `metrics.ts` makes the
 * metrics from what this module says of them, and `breakdowns.ts` says how each is worked out.
 */

import { COUNTY_DETAIL_LABELS, OTHER_SOURCES, STATE_AID_LABELS } from '../budget/costDetails.ts';
import { TAX_PAYER_LABELS, type TaxPayer } from '../budget/flows.ts';
import { APPROPRIATION_LABELS, SCHOOL_SPENDING_LABELS, type CategoryLabel } from '../budget/labels.ts';
import { SOURCE_LABELS, SPENDING_BODIES, type FlowSource, type SpendingBody } from '../budget/localFlow.ts';
import {
  BODY_PART_LABELS,
  isPayer,
  labelOfUse,
  PAYER_LABELS,
  PROPERTY_OF_PAYER,
  serviceCost,
  serviceDetails,
  UNKNOWN_USE,
  USE_GROUPS,
  type CostBasis,
  type ServiceScope,
} from '../budget/serviceCosts.ts';
import { PAYERS } from '../budget/townComparison.ts';
import type { AppropriationCategory, SchoolSpendingCategory, TownFacts } from '../data/townFacts.ts';
import type { NumberMetricId } from './metrics.ts';

/** What a cost is measured in: dollars for each resident, household, or student, or a share of the service's whole cost. */
export type CostMeasure = CostBasis | 'share';

/** One number in the stacked bars. */
export type CostFigure = {
  scope: ServiceScope;
  measure: CostMeasure;

  /** The part of the bar: a `Payer`, a key of `ServiceCost.byUse`, or `TOTAL_PART` for the whole bar. */
  part: string;

  /** The key of one of the part's details (see `serviceDetails`), or null for the whole part. */
  detail: string | null;
};

/** The id of a metric that only the stacked bars have: its scope, measure, part and, for a detail, the detail's key. */
export type CostMetricId = `cost:${string}`;

/** The part that stands for a service's whole cost, for a measure that has no other metric for it. */
export const TOTAL_PART = 'total';

/** The metric for what each service costs a resident in all. */
const RESIDENT_TOTALS: Record<ServiceScope, NumberMetricId> = {
  all: 'spendingPerResident',
  schools: 'body:schools',
  town: 'body:town',
  county: 'body:county',
};

/** The metric for what a service costs in all, for each resident, household, or student. */
export function totalMetricId(scope: ServiceScope, basis: CostBasis): NumberMetricId {
  switch (basis) {
    case 'resident':
      return RESIDENT_TOTALS[scope];
    case 'household':
      return costMetricId({ scope, measure: basis, part: TOTAL_PART, detail: null });
    case 'student':
      return 'schoolSpendingPerStudent';
  }
}

/** The metric for the number of people that a cost is divided by. */
export function divisorMetricId(basis: Exclude<CostBasis, 'household'>): NumberMetricId {
  return basis === 'student' ? 'studentCount' : 'population';
}

/** Whether a part is one of the bodies that all the services together are split into. */
function isBody(part: string): part is SpendingBody {
  return SPENDING_BODIES.some((body) => body === part);
}

/**
 * The keys of the details that a part can have in any town. Empty for a part whose details cannot be compared: the
 * special districts, which have names of a town's own, and a budget that is not collected.
 */
export function detailKeysOf(scope: ServiceScope, part: string): string[] {
  if (part === 'homes' || part === 'businesses') {
    return PROPERTY_OF_PAYER[part];
  }

  if (part === 'other') {
    return OTHER_SOURCES;
  }

  if (part === 'stateAid') {
    return scope === 'all' ? Object.keys(STATE_AID_LABELS) : ['stateAid'];
  }

  if (scope !== 'all') {
    return USE_GROUPS[scope].find((group) => group.key === part)?.categories ?? [];
  }

  switch (part) {
    case 'schools':
      return Object.keys(SCHOOL_SPENDING_LABELS);
    case 'town':
      return Object.keys(APPROPRIATION_LABELS);
    case 'county':
      return Object.keys(COUNTY_DETAIL_LABELS);
    default:
      return [];
  }
}

/** The metric that the site already has for a figure, or null if only the stacked bars show it. */
function existingMetricId({ scope, measure, part, detail }: CostFigure): NumberMetricId | null {
  if (measure === 'share' || measure === 'household') {
    return null;
  }

  if (scope === 'all') {
    if (detail === null) {
      if (part === 'homes') {
        return 'flowSource:residential';
      }

      if (part === 'businesses') {
        return 'flowSource:nonResidential';
      }

      return part === 'stateAid' ? 'flowSource:stateAid' : isBody(part) ? `body:${part}` : null;
    }

    if (part === 'other') {
      return `flowSource:${detail as FlowSource}`;
    }

    // Aid to the schools or to the town is the state aid in that service's own cost.
    if (part === 'stateAid') {
      return costMetricId({ scope: detail as 'schools' | 'town', measure, part, detail: null });
    }
  }

  if (detail === null || isPayer(part)) {
    return null;
  }

  if (scope === 'schools' || part === 'schools') {
    const category = detail as SchoolSpendingCategory;

    return measure === 'student' ? `schoolCategory:${category}` : `schoolCategoryPerResident:${category}`;
  }

  return scope === 'town' || part === 'town' ? `townCategory:${detail as AppropriationCategory}` : null;
}

/**
 * The id of the metric for a number in the stacked bars. A detail that is all there is of its part has the part's id,
 * and so does one that cannot be compared between towns, such as a special district.
 */
export function costMetricId(figure: CostFigure): NumberMetricId {
  const { scope, measure, part, detail } = figure;
  const existing = existingMetricId(figure);
  if (existing) {
    return existing;
  }

  // A category of the schools' or the town's budget costs a household the same whether all services are shown or only one.
  // A group that holds a single category is that category.
  if (measure === 'household' && !isPayer(part) && (scope === 'schools' || scope === 'town')) {
    const categories = detailKeysOf(scope, part);
    const category = detail ?? (categories.length === 1 ? categories[0] : null);

    if (category !== null) {
      return costMetricId({ scope: 'all', measure, part: scope, detail: category });
    }
  }

  if (detail !== null && detailKeysOf(scope, part).length < 2) {
    return costMetricId({ ...figure, detail: null });
  }

  return `cost:${[scope, measure, part, ...(detail === null ? [] : [detail])].join(':')}`;
}

/** The figure that the parameter of a `CostMetricId` names, e.g. `schools:student:homes`. */
export function costFigureOf(parameter: string): CostFigure {
  const [scope, measure, part, detail = null] = parameter.split(':');

  return { scope: scope as ServiceScope, measure: measure as CostMeasure, part, detail };
}

/** The ids of every metric that only the stacked bars have. */
export function costMetricIds(): CostMetricId[] {
  const views: [ServiceScope, CostMeasure][] = [
    ['all', 'resident'],
    ['all', 'household'],
    ['all', 'share'],
    ['schools', 'resident'],
    ['schools', 'household'],
    ['schools', 'student'],
    ['schools', 'share'],
    ['town', 'resident'],
    ['town', 'household'],
    ['town', 'share'],
    ['county', 'resident'],
    ['county', 'household'],
    ['county', 'share'],
  ];
  const ids = views.flatMap(([scope, measure]) => {
    const uses = scope === 'all' ? SPENDING_BODIES : USE_GROUPS[scope].map((group) => group.key);

    return [...PAYERS, ...uses].flatMap((part) =>
      [null, ...detailKeysOf(scope, part)].map((detail) => costMetricId({ scope, measure, part, detail })),
    );
  });

  const totals = SERVICE_SCOPES.map((scope) => totalMetricId(scope, 'household'));

  return [...new Set([...totals, ...ids])].filter((id): id is CostMetricId => id.startsWith('cost:'));
}

/** What each service's whole cost is. */
const TOTAL_LABELS: Record<ServiceScope, CategoryLabel> = {
  all: {
    name: 'Whole cost',
    description:
      'The whole budgets of the schools and the town, and the property tax that the town pays the county and any special districts that residents pay for.',
  },
  schools: {
    name: 'Whole cost',
    description: 'The school district’s whole budget, or the town’s share of it, for each district the town pays for.',
  },
  town: { name: 'Whole cost', description: 'The town’s whole budget, with its library.' },
  county: { name: 'Whole tax', description: 'The property tax that the town pays the county.' },
};

const SERVICE_SCOPES = Object.keys(TOTAL_LABELS) as ServiceScope[];

/** The name and description of a part. */
function labelOfPart(scope: ServiceScope, part: string): CategoryLabel {
  if (part === TOTAL_PART) {
    return TOTAL_LABELS[scope];
  }

  if (isPayer(part)) {
    return PAYER_LABELS[part];
  }

  const label =
    scope === 'all' ? BODY_PART_LABELS[part as SpendingBody] : USE_GROUPS[scope].find((group) => group.key === part);
  if (!label) {
    throw new Error(`The cost of ${scope} has no part named ${part}.`);
  }

  return label;
}

/** The name and description of what a figure counts, without what it is measured in. */
export function labelOfFigure({ scope, part, detail }: CostFigure): CategoryLabel {
  if (detail === null) {
    return labelOfPart(scope, part);
  }

  if (part === 'homes' || part === 'businesses') {
    return TAX_PAYER_LABELS[detail as TaxPayer];
  }

  if (part === 'other') {
    return SOURCE_LABELS[detail as FlowSource];
  }

  if (part === 'stateAid') {
    return STATE_AID_LABELS[detail as keyof typeof STATE_AID_LABELS];
  }

  if (scope !== 'all') {
    return labelOfUse(scope, detail);
  }

  return part === 'county'
    ? COUNTY_DETAIL_LABELS[detail as keyof typeof COUNTY_DETAIL_LABELS]
    : labelOfUse(part as 'schools' | 'town', detail);
}

/** What each service is called at the start of a metric's name. */
const SCOPE_NAMES: Record<ServiceScope, string> = {
  all: 'All services',
  schools: 'Schools',
  town: 'Town',
  county: 'County',
};

/** What each measure in dollars is called at the end of a metric's name. */
const BASIS_NAMES: Record<CostBasis, string> = {
  resident: 'per resident',
  household: 'per household',
  student: 'per student',
};

/** What the shares of each service's cost are called at the end of a metric's name. */
const SHARE_NAMES: Record<ServiceScope, string> = {
  all: 'share of all services’ cost',
  schools: 'share of the schools’ cost',
  town: 'share of the town’s cost',
  county: 'share of the county’s tax',
};

/** What each measure means, in a sentence. */
const MEASURE_NOTES: Record<CostMeasure, string> = {
  resident: 'It is divided by the town’s residents.',
  household:
    'It is divided by the town’s households. A household is everyone who lives in one home, which can be one person or a family.',
  student: 'It covers the town’s own school district, and is divided by its students.',
  share: 'It is shown as a share of the whole cost.',
};

/** The name and definition of the metric for a figure. */
export function describeCostFigure(figure: CostFigure): { name: string; definition: string } {
  const { scope, measure, part, detail } = figure;
  const { name, description } = labelOfFigure(figure);

  // A category of one body's budget is named for that body, because two budgets can have categories of the same name.
  const service = detail !== null && (part === 'schools' || part === 'town') ? part : scope;

  return {
    name: `${SCOPE_NAMES[service]}: ${name}, ${measure === 'share' ? SHARE_NAMES[scope] : BASIS_NAMES[measure]}`,
    definition: `${description} ${MEASURE_NOTES[measure]}`,
  };
}

/**
 * A figure's value for a town, in dollars, or as a fraction for a share. Null if the town has no such cost, or if the budget
 * that would say is not collected.
 */
export function costFigureValue(town: TownFacts, { scope, measure, part, detail }: CostFigure): number | null {
  const basis: CostBasis = measure === 'share' ? 'resident' : measure;
  const cost = serviceCost(town, scope, basis);
  if (!cost) {
    return null;
  }

  const isBudgetMissing = (scope === 'schools' && town.schools === null) || (scope === 'town' && town.budget === null);

  // Only the property tax is known without a budget, and the whole cost counts it.
  if (isBudgetMissing && part !== 'homes' && part !== 'businesses' && part !== UNKNOWN_USE && part !== TOTAL_PART) {
    return null;
  }

  let amount: number;
  if (detail === null) {
    amount = part === TOTAL_PART ? cost.total : isPayer(part) ? cost.byPayer[part] : (cost.byUse[part] ?? 0);
  } else {
    const details = serviceDetails(town, scope, basis, part);
    if (!details) {
      return null;
    }

    amount = details.find((candidate) => candidate.key === detail)?.amount ?? 0;
  }

  if (measure !== 'share') {
    return amount;
  }

  return cost.total > 0 ? amount / cost.total : 0;
}
