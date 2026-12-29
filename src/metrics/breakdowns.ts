/**
 * How each comparable number is worked out: the figures that are added, multiplied or divided to make it, for the
 * drawer to list. A reader can check the number against them, and open each one that is itself a metric, down
 * to figures that a source document prints.
 *
 * `breakdownOf` gives the `Breakdown` of a metric for a town, and `breakdownValue` does its arithmetic, which
 * the tests hold to the metric's own value. A metric that has no breakdown is a figure that the site shows as a source
 * gives it, or counts from a source's records; `UNBROKEN_METRICS` says which.
 *
 * ## Design
 *
 * A budget's total is printed in the budget, so it does not need adding up, but its breakdown shows what funding the total
 * includes. Those sums are marked `isPrinted`, so that the drawer does not claim that the site added them.
 */

import { propertyTaxByPayer, sourceId } from '../budget/flows.ts';
import {
  APPROPRIATION_LABELS,
  formatMoney,
  formatPercentPrecise,
  LEVY_BODY_LABELS,
  REVENUE_LABELS,
  SCHOOL_SPENDING_LABELS,
  type LevyBody,
} from '../budget/labels.ts';
import {
  bodyId,
  BODY_NAMES,
  SOURCE_LABELS,
  SPENDING_BODIES,
  type FlowSource,
  type SpendingBody,
} from '../budget/localFlow.ts';
import { propertyTaxOf, serviceCost, serviceDetails, UNKNOWN_USE, type CostBasis } from '../budget/serviceCosts.ts';
import {
  LEFT_OUT_OF_STATE_COST,
  residentialShareOfTaxBase,
  residentPaidDistricts,
  schoolCategoryCost,
  schoolDistrictsOf,
  townShareOf,
} from '../budget/townFigures.ts';
import type { DemographicShare } from '../data/demographics.ts';
import type { SourceId } from '../data/sources.ts';
import type {
  AppropriationCategory,
  BudgetCategoryTotal,
  CountyTax,
  SchoolSpendingCategory,
  TownFacts,
} from '../data/townFacts.ts';
import {
  costFigureOf,
  costFigureValue,
  costMetricId,
  divisorMetricId,
  detailKeysOf,
  labelOfFigure,
  TOTAL_PART,
  totalMetricId,
  type CostFigure,
} from './costMetrics.ts';
import {
  bodyProvenance,
  costFigureProvenance,
  DEMOGRAPHIC_LABELS,
  formatMetric,
  localFlowOf,
  metricFor,
  populationChangeCounts,
  schoolCostSources,
  schoolYearOf,
  splitId,
  type MetricFormat,
  type NumberMetricId,
} from './metrics.ts';

/** One figure that a number is worked out from. */
export type BreakdownPart = {
  name: string;

  /** The figure, negative if it is taken off a sum. */
  value: number;
  format: MetricFormat;
  year: string;
  sources: SourceId[];

  /** What the figure covers, or how it was worked out, in a sentence. */
  note?: string;

  /** The metric that the figure is, so that the reader can open it; missing if it is not one. */
  metric?: NumberMetricId;
};

/**
 * How a number is worked out: a sum of figures; a first figure divided by a second, or multiplied by it; or the
 * change from an earlier figure to a later one, as a fraction of the earlier.
 */
export type Breakdown =
  | {
      kind: 'sum';
      parts: BreakdownPart[];

      /** Whether a source prints the total, so that the parts show what it includes. */
      isPrinted: boolean;
    }
  | { kind: 'quotient' | 'product'; parts: [BreakdownPart, BreakdownPart] }
  | { kind: 'change'; parts: [later: BreakdownPart, earlier: BreakdownPart] };

/** Why a metric has no breakdown: a source gives the figure, or the site counts it from the source's records. */
export type UnbrokenReason = 'given' | 'counted';

/** The metrics that are not worked out from other figures. */
export const UNBROKEN_METRICS: Partial<Record<NumberMetricId, UnbrokenReason>> = {
  population: 'given',
  landArea: 'given',
  medianHouseholdIncome: 'given',
  medianFamilyIncome: 'given',
  incomePerCapita: 'given',
  medianAge: 'given',
  householdSize: 'given',
  householdCount: 'given',
  studentCount: 'given',
  stateCostPerPupil: 'given',
  netDebt: 'given',
  averageHomeBill: 'given',
  averageSalePrice: 'given',
  effectiveTaxRate: 'given',
  debtShareOfValue: 'given',
  condominiumsInLargeComplexes: 'counted',
};

/** The number that a breakdown's figures come to. */
export function breakdownValue(breakdown: Breakdown): number {
  if (breakdown.kind === 'sum') {
    return breakdown.parts.reduce((total, part) => total + part.value, 0);
  }

  const [first, second] = breakdown.parts;
  switch (breakdown.kind) {
    case 'quotient':
      return first.value / second.value;
    case 'product':
      return first.value * second.value;
    case 'change':
      return first.value / second.value - 1;
  }
}

/** The smallest amount, in dollars, that is not a rounding error of the arithmetic itself. */
const SMALLEST_AMOUNT = 1e-6;

/** The decimal places of an area in square miles, as many as the Census Bureau gives. */
const AREA_DECIMALS = 3;

/** A value as the breakdown shows it: exact to the dollar, or to a tenth of a percent, so a reader can check it. */
export function formatExact(format: MetricFormat, value: number): string {
  switch (format) {
    case 'moneyCompact':
      return formatMoney(value);
    case 'percent':
      return formatPercentPrecise(value);
    case 'area':
      return `${value.toFixed(AREA_DECIMALS)} square miles`;
    default:
      return formatMetric(format, value);
  }
}

/** A sum that the site makes, without the figures that are zero; null if they all are. */
function sum(parts: BreakdownPart[], isPrinted = false): Breakdown | null {
  const present = parts.filter((part) => part.value !== 0);

  return present.length > 0 ? { kind: 'sum', parts: present, isPrinted } : null;
}

/** A first figure divided by a second. */
function quotient(dividend: BreakdownPart, divisor: BreakdownPart): Breakdown {
  return { kind: 'quotient', parts: [dividend, divisor] };
}

/** A figure that is a metric of its own, with what it covers here, if that needs saying. Throws if the town lacks it. */
function metricPart(id: NumberMetricId, town: TownFacts, note?: string): BreakdownPart {
  const metric = metricFor(id);
  const reading = metric.read(town);
  if (!reading) {
    throw new Error(`${town.place} has no ${id} to work a figure out from.`);
  }

  return {
    name: metric.name,
    value: reading.value,
    format: metric.format,
    year: reading.year,
    sources: reading.sources,
    note,
    metric: id,
  };
}

/** A figure in dollars from the town's property tax table. */
function levyPart(town: TownFacts, name: string, value: number, note?: string): BreakdownPart {
  return { name, value, format: 'money', year: String(town.levy.year), sources: town.levy.sources, note };
}

/** All the property tax on the general bill. */
function totalLevyPart(town: TownFacts): BreakdownPart {
  return levyPart(
    town,
    'All property tax on the general bill',
    town.levy.total,
    'For the schools, the town, the county, and the library. Special districts’ taxes are not in it.',
  );
}

/** The names of a budget category's largest lines, in a sentence. */
function linesNote({ largestLines }: BudgetCategoryTotal<string>): string | undefined {
  return largestLines.length > 0
    ? `Its largest lines: ${largestLines.map((line) => `${line.label}, ${formatMoney(line.amount)}`).join('; ')}.`
    : undefined;
}

/** What the town pays for schools: its budget, or its school tax if the budget is not collected. */
function schoolsPart(town: TownFacts): BreakdownPart {
  return town.schools
    ? metricPart('schoolBudgetTotal', town, 'The budget from all its funding: property tax, state aid, and the rest.')
    : levyPart(town, 'School property tax', town.levy.schools, 'Its whole school budget is not collected yet.');
}

/** What the town government costs: its budget, or its property tax if the budget is not collected. */
function townPart(town: TownFacts): BreakdownPart {
  return town.budget
    ? metricPart(
        'townBudgetTotal',
        town,
        'The budget from all its funding: property tax, fees, state aid, and the rest.',
      )
    : levyPart(
        town,
        'Town property tax, with the library’s',
        town.levy.town + town.levy.library,
        'Its whole town budget is not collected yet.',
      );
}

/** What the town's owners pay the county. */
function countyPart(town: TownFacts): BreakdownPart {
  return metricPart('countyLevyTotal', town, 'Only the tax that this town pays, not the county’s whole budget.');
}

/** The combined total: each body's budget, or the tax that the town pays it. */
function combinedParts(town: TownFacts): BreakdownPart[] {
  return [
    schoolsPart(town),
    townPart(town),
    countyPart(town),
    metricPart('specialDistrictsTotal', town, 'Only their taxes, not any other money they receive.'),
  ];
}

/** What the special districts that residents pay for levy, which the figures per resident count. */
function residentPaidDistrictsPart(town: TownFacts): BreakdownPart {
  const districts = residentPaidDistricts(town);
  if (districts.length === town.levy.districts.length) {
    return metricPart('specialDistrictsTotal', town);
  }

  return levyPart(
    town,
    'Special district levies that residents pay',
    districts.reduce((total, district) => total + district.levy, 0),
    `${districts.map((district) => `${district.name}, ${formatMoney(district.levy)}`).join('; ')}.`,
  );
}

/** What each body costs the town in a year, before it is divided by the residents. */
const BODY_PARTS: Record<SpendingBody, (town: TownFacts) => BreakdownPart> = {
  schools: schoolsPart,
  town: townPart,
  county: countyPart,
  districts: residentPaidDistrictsPart,
};

/**
 * What a town pays for its school districts. For a district of the town's own, the budget prints the total, and the parts are
 * its funding. Otherwise it is the town's share of a shared district, or two districts together.
 */
function schoolBudgetBreakdown(town: TownFacts): Breakdown | null {
  const districts = schoolDistrictsOf(town);
  if (districts.length === 0) {
    return null;
  }

  const [first] = districts;
  const year = schoolYearOf(town);
  if (districts.length === 1 && !first.townShare) {
    const { propertyTax, stateAid, reserves, other } = first.revenues;
    const part = (name: string, value: number, note?: string): BreakdownPart => ({
      name,
      value,
      format: 'money',
      year,
      sources: first.sources,
      note,
    });

    return sum(
      [
        part('Property tax', propertyTax, 'For the school year, so it can differ from the tax for the calendar year.'),
        part(SOURCE_LABELS.stateAid.name, stateAid),
        part(SOURCE_LABELS.surplus.name, reserves, SOURCE_LABELS.surplus.description),
        part('Other revenue', other, 'The rest of the total: grants, fees, and state aid for debt payments.'),
      ],
      true,
    );
  }

  if (districts.length === 1 && first.townShare) {
    return {
      kind: 'product',
      parts: [
        { name: `Budget of ${first.district}`, value: first.total, format: 'money', year, sources: first.sources },
        {
          name: `${town.place}’s share of the district’s property tax`,
          value: first.townShare.value,
          format: 'percent',
          year,
          sources: first.townShare.sources,
        },
      ],
    };
  }

  return sum(
    districts.map((district) => ({
      name: `Budget of ${district.district}`,
      value: district.total * townShareOf(district),
      format: 'money',
      year: `${district.schoolYear} school year`,
      sources: [...district.sources, ...(district.townShare?.sources ?? [])],
      note: district.townShare
        ? `${formatPercentPrecise(district.townShare.value)} of ${formatMoney(district.total)}, which is ${town.place}’s share of the district’s property tax.`
        : undefined,
    })),
  );
}

/** The town's budget by where its money comes from. The budget prints the total. */
function townBudgetBreakdown({ budget }: TownFacts): Breakdown | null {
  return (
    budget &&
    sum(
      budget.revenues.map((revenue) => ({
        name: REVENUE_LABELS[revenue.category].name,
        value: revenue.amount,
        format: 'money',
        year: String(budget.year),
        sources: budget.sources,
        note: linesNote(revenue),
      })),
      true,
    )
  );
}

/** What each of the county's taxes is called. */
const COUNTY_TAX_NAMES: Record<CountyTax['kind'], string> = {
  general: 'County’s main tax',
  library: 'County library tax',
  health: 'County health tax',
  openSpace: 'County open space tax',
};

/** The county's taxes on the town, less any state aid that pays part of them. */
function countyLevyBreakdown(town: TownFacts): Breakdown | null {
  return sum([
    ...town.levy.countyTaxes.map((tax) => levyPart(town, COUNTY_TAX_NAMES[tax.kind], tax.levy)),
    levyPart(town, 'State aid', -town.levy.countyStateAid, 'It pays part of the county’s main tax, so owners do not.'),
  ]);
}

/** One source of the main diagram: what each body gets from it, per resident. */
function flowSourceBreakdown(town: TownFacts, source: FlowSource): Breakdown | null {
  const { links } = localFlowOf(town);

  return sum(
    SPENDING_BODIES.map((body) => {
      const perResident = links
        .filter((link) => link.sourceId === sourceId(source) && link.targetId === bodyId(body))
        .reduce((total, link) => total + link.perResident, 0);
      const { year, sources } = bodyProvenance(town, body);

      return {
        name: `${BODY_NAMES[body]}, per resident`,
        value: perResident,
        format: 'money',
        year,
        sources,
        note: `${formatMoney(perResident * town.population.value)} in all, divided by ${town.population.value.toLocaleString('en-US')} residents.`,
      };
    }),
  );
}

/** A share of the town's taxable value held by one kind of property. */
function taxBasePart(town: TownFacts, name: string, value: number): BreakdownPart {
  return {
    name,
    value,
    format: 'percent',
    year: String(town.taxBaseShares.year),
    sources: town.taxBaseShares.sources,
  };
}

/** The two kinds of housing, as this module's figures name them. */
type Housing = 'homes' | 'apartments';

/** The names of a kind of housing's share of taxable value, its property tax and its residents. */
const HOUSING_NAMES: Record<Housing, { share: string; tax: string; residents: string }> = {
  homes: {
    share: 'Homes’ share of taxable value',
    tax: 'Property tax on homes',
    residents: 'Residents in homes',
  },
  apartments: {
    share: 'Apartment buildings’ share of taxable value',
    tax: 'Property tax on apartment buildings',
    residents: 'Residents in apartment buildings',
  },
};

/** A kind of housing's share of the town's taxable value. */
function housingSharePart(town: TownFacts, housing: Housing): BreakdownPart {
  return taxBasePart(town, HOUSING_NAMES[housing].share, town.taxBaseShares[housing]);
}

/** The property tax paid on a kind of housing: its share of taxable value, applied to the levy. */
function housingTaxPart(town: TownFacts, housing: Housing): BreakdownPart {
  const share = town.taxBaseShares[housing];

  return {
    ...levyPart(
      town,
      HOUSING_NAMES[housing].tax,
      town.levy.total * share,
      `${formatPercentPrecise(share)} of ${formatMoney(town.levy.total)}, its share of taxable value applied to all property tax on the general bill.`,
    ),
    sources: [...town.levy.sources, ...town.taxBaseShares.sources],
  };
}

/** The Census's count of residents in a kind of housing. */
function housingResidentsPart(town: TownFacts, housing: Housing): BreakdownPart {
  const { inHomes, inApartments, years, sources } = town.residents;

  return {
    name: HOUSING_NAMES[housing].residents,
    value: (housing === 'homes' ? inHomes : inApartments).estimate,
    format: 'count',
    year: `Census ${years}`,
    sources,
  };
}

/** The Census's count of residents in both kinds of housing. */
function allHousingResidentsPart(town: TownFacts): BreakdownPart {
  const homes = housingResidentsPart(town, 'homes');

  return {
    ...homes,
    name: 'Residents in homes and apartment buildings',
    value: homes.value + housingResidentsPart(town, 'apartments').value,
    note: 'The two together.',
  };
}

/** The part of the town's budget that property tax on housing pays. */
function townResidentialShareBreakdown(town: TownFacts): Breakdown | null {
  if (!town.budget) {
    return null;
  }

  const levy = town.budget.revenues.find((revenue) => revenue.category === 'propertyTax')?.amount ?? 0;
  const byPayer = new Map(propertyTaxByPayer(levy, town.taxBaseShares));

  return quotient(
    {
      name: 'Property tax on homes and apartments, in the budget',
      value: (byPayer.get('homes') ?? 0) + (byPayer.get('apartments') ?? 0),
      format: 'money',
      year: `${town.budget.year} budget, ${town.taxBaseShares.year} tax list`,
      sources: [...town.budget.sources, ...town.taxBaseShares.sources],
      note: `Housing’s share of taxable value, applied to the budget’s ${formatMoney(levy)} of property tax.`,
    },
    metricPart('townBudgetTotal', town),
  );
}

/** The whole budget of the district that the figures per student describe. */
function districtBudgetPart(town: TownFacts): BreakdownPart | null {
  const schools = town.schools;
  if (!schools) {
    return null;
  }

  // The total on the page is this district's whole budget only for a town with one district, of its own.
  return !schools.townShare && !town.regionalSchools
    ? metricPart('schoolBudgetTotal', town)
    : {
        name: `Budget of ${schools.district}`,
        value: schools.total,
        format: 'money',
        year: schoolYearOf(town),
        sources: schools.sources,
      };
}

/** The categories of school spending that the state counts in its cost per pupil, or those it leaves out, per student. */
function schoolGroupBreakdown(town: TownFacts, isCountedByState: boolean): Breakdown | null {
  return sum(
    (town.schools?.spending ?? [])
      .filter((line) => LEFT_OUT_OF_STATE_COST.has(line.category) !== isCountedByState)
      .map((line) => metricPart(`schoolCategory:${line.category}`, town)),
  );
}

/** A category of a budget, as the figure that is divided by students or residents. */
function categoryPart(
  name: string,
  line: BudgetCategoryTotal<string> | undefined,
  year: string,
  sources: SourceId[],
): BreakdownPart {
  return {
    name: `${name}, in the budget`,
    value: line?.amount ?? 0,
    format: 'money',
    year,
    sources,
    note: line && linesNote(line),
  };
}

/** What a share of the town's people, households or homes is a share of. */
const DEMOGRAPHIC_WHOLES: Record<DemographicShare, string> = {
  under18: 'All residents',
  from18To24: 'All residents',
  from25To44: 'All residents',
  from45To64: 'All residents',
  over65: 'All residents',
  white: 'All residents',
  asian: 'All residents',
  black: 'All residents',
  hispanic: 'All residents',
  twoOrMoreRaces: 'All residents',
  otherRace: 'All residents',
  marriedCouples: 'All households',
  otherFamilies: 'All households',
  livingAlone: 'All households',
  otherHouseholds: 'All households',
  withChildren: 'All households',
  over65LivingAlone: 'All households',
  ownerOccupied: 'All occupied homes',
  renterOccupied: 'All occupied homes',
  vacantHomes: 'All homes',
  peopleInPoverty: 'All residents whose income the Census compares with the poverty level',
  familiesInPoverty: 'All families',
};

/** The Census's counts that a share of the town's people, households or homes is worked out from. */
function demographicBreakdown(town: TownFacts, share: DemographicShare): Breakdown | null {
  const estimate = town.demographics.shares[share];
  if (!estimate) {
    return null;
  }

  const part = (name: string, value: number): BreakdownPart => ({
    name,
    value,
    format: 'count',
    year: `Census ${town.demographics.years}`,
    sources: estimate.sources,
  });

  return quotient(part(DEMOGRAPHIC_LABELS[share].name, estimate.part), part(DEMOGRAPHIC_WHOLES[share], estimate.whole));
}

/** A body's share of the general property tax bill. */
function levyShareBreakdown(town: TownFacts, body: LevyBody): Breakdown {
  const dividend =
    body === 'county'
      ? metricPart('countyLevyTotal', town)
      : levyPart(town, `Property tax for: ${LEVY_BODY_LABELS[body].name.toLowerCase()}`, town.levy[body]);

  return quotient(dividend, totalLevyPart(town));
}

/**
 * A kind of property's tax for one service, for each resident or student: the service's property tax, times the kind of
 * property's share of the town's taxable value.
 */
function serviceTaxBreakdown(town: TownFacts, figure: CostFigure, basis: Exclude<CostBasis, 'household'>): Breakdown {
  const scope = figure.scope as 'schools' | 'town' | 'county';
  const value = costFigureValue(town, figure) ?? 0;
  const propertyTax = propertyTaxOf(town, scope, basis);
  const divisor = metricPart(divisorMetricId(basis), town);
  const { name } = labelOfFigure(figure);

  return {
    kind: 'product',
    parts: [
      {
        name: `Property tax for the ${scope}, per ${basis}`,
        value: propertyTax,
        format: 'money',
        ...costFigureProvenance(town, { ...figure, part: UNKNOWN_USE, detail: null }),
        note: `${formatMoney(propertyTax * divisor.value)} in all, divided by ${divisor.value.toLocaleString('en-US')} ${basis}s.`,
      },
      taxBasePart(
        town,
        `Share of the town’s taxable value: ${name.replace('Tax on ', '')}`,
        propertyTax > 0 ? value / propertyTax : 0,
      ),
    ],
  };
}

/** A kind of property's tax for all the services together: its tax for each of them. */
function allServicesTaxBreakdown(town: TownFacts, figure: CostFigure): Breakdown | null {
  const parts = (['schools', 'town', 'county'] as const).map((scope) =>
    metricPart(costMetricId({ ...figure, scope }), town),
  );
  const districtsTax = (costFigureValue(town, figure) ?? 0) - parts.reduce((total, part) => total + part.value, 0);

  return sum([
    ...parts,
    levyPart(
      town,
      'Special districts, per resident',
      Math.abs(districtsTax) < SMALLEST_AMOUNT ? 0 : districtsTax,
      'An estimate: garbage taxes are counted as paid by homes, and the others are split as other property tax is.',
    ),
  ]);
}

/** The town's residents for each of its households. */
function residentsPerHouseholdPart(town: TownFacts): BreakdownPart {
  const households = metricPart('householdCount', town);
  const residents = town.population.value;

  return {
    name: 'Residents for each household',
    value: residents / households.value,
    format: 'averagePeople',
    year: households.year,
    sources: [...new Set([...town.population.sources, ...households.sources])],
    note: `${residents.toLocaleString('en-US')} residents, divided by ${households.value.toLocaleString('en-US')} households.`,
  };
}

/** How a number in the overview's stacked bars is worked out (see `costMetrics.ts`). */
function costBreakdown(town: TownFacts, figure: CostFigure): Breakdown | null {
  const { scope, measure, part, detail } = figure;
  const value = costFigureValue(town, figure);
  if (!value) {
    return null;
  }

  if (measure === 'share') {
    return quotient(
      metricPart(costMetricId({ ...figure, measure: 'resident' }), town),
      metricPart(totalMetricId(scope, 'resident'), town),
    );
  }

  if (measure === 'household') {
    const residentFigure: CostFigure = { ...figure, measure: 'resident' };

    return {
      kind: 'product',
      parts: [
        metricPart(part === TOTAL_PART ? totalMetricId(scope, 'resident') : costMetricId(residentFigure), town),
        residentsPerHouseholdPart(town),
      ],
    };
  }

  // A part with several details is their sum.
  const detailKeys = detailKeysOf(scope, part);
  if (detail === null && detailKeys.length > 1) {
    const details = serviceDetails(town, scope, measure, part) ?? [];

    return sum(details.map(({ key }) => metricPart(costMetricId({ ...figure, detail: key }), town)));
  }

  if (part === 'homes' || part === 'businesses') {
    return scope === 'all' ? allServicesTaxBreakdown(town, figure) : serviceTaxBreakdown(town, figure, measure);
  }

  // What is left is a line of a budget or a tax, divided by the residents or students.
  const divisor = metricPart(divisorMetricId(measure), town);
  const source = detail ?? part;
  const revenue = scope === 'town' ? town.budget?.revenues.find((line) => line.category === source) : undefined;

  return quotient(
    {
      name: labelOfFigure(figure).name,
      value: value * divisor.value,
      format: 'money',
      ...costFigureProvenance(town, figure),
      note: revenue && linesNote(revenue),
    },
    divisor,
  );
}

/** The breakdown of a metric that belongs to a family, such as `body:schools`. */
function familyBreakdown(id: NumberMetricId, town: TownFacts): Breakdown | null {
  const [family, parameter] = splitId(id);
  switch (family) {
    case 'flowSource':
      return flowSourceBreakdown(town, parameter as FlowSource);
    case 'body':
      return quotient(BODY_PARTS[parameter as SpendingBody](town), metricPart('population', town));
    case 'demographic':
      return demographicBreakdown(town, parameter as DemographicShare);
    case 'cost':
      return costBreakdown(town, costFigureOf(parameter));
    case 'levyShare':
      return levyShareBreakdown(town, parameter as LevyBody);

    case 'schoolCategory': {
      const category = parameter as SchoolSpendingCategory;
      const line = town.schools?.spending.find((candidate) => candidate.category === category);

      return (
        town.schools &&
        quotient(
          categoryPart(SCHOOL_SPENDING_LABELS[category].name, line, schoolYearOf(town), town.schools.sources),
          metricPart('studentCount', town),
        )
      );
    }

    case 'schoolCategoryPerResident': {
      const category = parameter as SchoolSpendingCategory;
      const cost = schoolCategoryCost(town, category);
      const isShared = schoolDistrictsOf(town).some((district) => district.townShare !== null);
      const line = town.schools?.spending.find((candidate) => candidate.category === category);

      // With one district of the town's own, the cost is a figure in its budget. Otherwise it is worked out from more.
      const part = categoryPart(
        SCHOOL_SPENDING_LABELS[category].name,
        line,
        schoolYearOf(town),
        schoolCostSources(town),
      );
      const counted: BreakdownPart =
        isShared || town.regionalSchools
          ? {
              ...part,
              name: `${SCHOOL_SPENDING_LABELS[category].name}, the town’s part`,
              note: `From the budgets of ${schoolDistrictsOf(town)
                .map((district) =>
                  district.townShare
                    ? `${district.district} (the town’s ${formatPercentPrecise(district.townShare.value)} share)`
                    : district.district,
                )
                .join(' and ')}.`,
            }
          : part;

      return cost === null ? null : quotient({ ...counted, value: cost }, metricPart('population', town));
    }

    case 'townCategory': {
      const category = parameter as AppropriationCategory;
      const line = town.budget?.appropriations.find((candidate) => candidate.category === category);

      return (
        town.budget &&
        quotient(
          categoryPart(APPROPRIATION_LABELS[category].name, line, String(town.budget.year), town.budget.sources),
          metricPart('population', town),
        )
      );
    }

    default:
      throw new Error(`${id} has no breakdown, and is not listed as having none.`);
  }
}

/**
 * The figures that a metric's value for a town is worked out from. Null if the town lacks the value, or has nothing to add
 * up, or if the metric is one of `UNBROKEN_METRICS`. Throws for a metric that is neither broken down here nor
 * listed there, which is a mistake in the page's code.
 */
export function breakdownOf(id: NumberMetricId, town: TownFacts): Breakdown | null {
  if (id in UNBROKEN_METRICS || metricFor(id).read(town) === null) {
    return null;
  }

  switch (id) {
    case 'combinedBudgetTotal':
      return sum(combinedParts(town));
    case 'schoolBudgetTotal':
      return schoolBudgetBreakdown(town);
    case 'townBudgetTotal':
      return townBudgetBreakdown(town);
    case 'countyLevyTotal':
      return countyLevyBreakdown(town);
    case 'specialDistrictsTotal':
      return sum(town.levy.districts.map((district) => levyPart(town, district.name, district.levy)));

    case 'spendingPerResident':
      return sum(SPENDING_BODIES.map((body) => metricPart(`body:${body}`, town)));
    case 'propertyTaxPerResident':
      return sum([metricPart('flowSource:residential', town), metricPart('flowSource:nonResidential', town)]);
    case 'residentialShareOfSpending':
      return quotient(metricPart('flowSource:residential', town), metricPart('spendingPerResident', town));
    case 'schoolsResidentialShare': {
      const homesTax = town.schools && serviceCost(town, 'schools', 'resident')?.byPayer.homes;
      if (homesTax === null || homesTax === undefined) {
        return null;
      }

      return quotient(
        {
          name: 'Property tax on homes and apartments for the schools, per resident',
          value: homesTax,
          format: 'money',
          year: schoolYearOf(town),
          sources: [...schoolCostSources(town), ...town.taxBaseShares.sources],
          note: `The schools’ property tax, times the ${formatPercentPrecise(residentialShareOfTaxBase(town))} of the town’s taxable value that is homes and apartments, divided by its residents.`,
        },
        metricPart('body:schools', town),
      );
    }

    case 'townResidentialShare':
      return townResidentialShareBreakdown(town);

    case 'populationDensity':
      return quotient(metricPart('population', town), metricPart('landArea', town));
    case 'studentShareOfResidents':
      return quotient(metricPart('studentCount', town), metricPart('population', town));

    case 'populationChange': {
      const counts = populationChangeCounts(town);
      if (!counts) {
        return null;
      }

      const [later, earlier] = [counts.latest, counts.from].map((count): BreakdownPart => ({
        name: `Population, ${count.kind === 'census' ? 'counted by the census' : 'as the Census Bureau estimates it'}`,
        value: count.population,
        format: 'count',
        year: String(count.year),
        sources: count.sources,
      }));

      return { kind: 'change', parts: [later, earlier] };
    }

    case 'schoolSpendingPerStudent': {
      const budget = districtBudgetPart(town);

      return budget && quotient(budget, metricPart('studentCount', town));
    }

    case 'schoolCountedPerStudent':
      return schoolGroupBreakdown(town, true);
    case 'schoolOtherPerStudent':
      return schoolGroupBreakdown(town, false);

    case 'housingShareOfTaxBase':
      return sum([housingSharePart(town, 'homes'), housingSharePart(town, 'apartments')]);
    case 'residentialTaxTotal':
      return { kind: 'product', parts: [totalLevyPart(town), metricPart('housingShareOfTaxBase', town)] };
    case 'homesShareOfHousingTax':
      return quotient(housingSharePart(town, 'homes'), metricPart('housingShareOfTaxBase', town));
    case 'apartmentsShareOfHousingTax':
      return quotient(housingSharePart(town, 'apartments'), metricPart('housingShareOfTaxBase', town));
    case 'homesShareOfResidents':
      return quotient(housingResidentsPart(town, 'homes'), allHousingResidentsPart(town));
    case 'apartmentsShareOfResidents':
      return quotient(housingResidentsPart(town, 'apartments'), allHousingResidentsPart(town));
    case 'homesTaxPerResident':
      return quotient(housingTaxPart(town, 'homes'), housingResidentsPart(town, 'homes'));

    case 'apartmentsTaxPerResident':
      // The figure is zero, with nothing to divide by, for a town where no residents live in apartment buildings.
      return town.residents.inApartments.estimate > 0
        ? quotient(housingTaxPart(town, 'apartments'), housingResidentsPart(town, 'apartments'))
        : null;

    case 'levyPerResident':
      return quotient(totalLevyPart(town), metricPart('population', town));
    case 'levyShareTownAndLibrary':
      return quotient(
        levyPart(
          town,
          'Property tax for the town and its library',
          town.levy.town + town.levy.library,
          town.levy.library > 0
            ? `${formatMoney(town.levy.town)} for the town and ${formatMoney(town.levy.library)} for the library.`
            : undefined,
        ),
        totalLevyPart(town),
      );

    case 'taxBasePerResident':
      return quotient(
        {
          name: 'Market value of all taxable property, as the state estimates it',
          value: town.equalizedValue.value,
          format: 'money',
          year: String(town.equalizedValue.year),
          sources: town.equalizedValue.sources,
        },
        metricPart('population', town),
      );

    default:
      return familyBreakdown(id, town);
  }
}
