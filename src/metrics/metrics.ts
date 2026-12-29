/**
 * The comparable figures: every number on the page that a reader can tap to learn what it means and
 * how other towns compare. Each one is a `Metric`, which knows its name, its definition, how to show
 * its value, and how to read its value for any town.
 *
 * The page names a metric by its `MetricId`, a short string such as `spendingPerResident` or
 * `schoolCategory:instruction`. `metricFor` turns an id into its metric, and `readMetric` reads its
 * value for a town. A town that lacks the data for a metric (for example, a town whose budget is not
 * collected yet) reads as null, and is shown as not collected rather than as zero.
 *
 * Two of them are not numbers: a town's type and its county. These are `TraitMetric`s, whose values are
 * words, and the comparison lists them without bars or a rank.
 *
 * ## Design
 *
 * Each reading carries the year and the sources it comes from, because towns' figures can come from
 * different years: the comparison shows a town's year beside its value when it differs.
 */

import { BUDGET_ID, buildBudgetFlow, isResidentialLink, residentialShareOf, type FlowGraph } from '../budget/flows.ts';
import {
  APPROPRIATION_LABELS,
  formatMoney,
  formatMoneyCompact,
  formatPercent,
  formatRate,
  LEVY_BODY_LABELS,
  SCHOOL_SPENDING_LABELS,
  type LevyBody,
} from '../budget/labels.ts';
import {
  bodyId,
  BODY_NAMES,
  bodyPerResident,
  buildLocalFlow,
  FLOW_SOURCES,
  propertyTaxPerResident,
  SOURCE_LABELS,
  sourcePerResident,
  SPENDING_BODIES,
  type FlowSource,
  type SpendingBody,
} from '../budget/localFlow.ts';
import { groupQuartersShare, householdCount, USE_GROUPS } from '../budget/serviceCosts.ts';
import {
  combinedLocalBudget,
  groupByStateCost,
  LEFT_OUT_OF_STATE_COST,
  passedToSchoolsShare,
  residentialTaxFigures,
  schoolCategoryCost,
  schoolCost,
  schoolDistrictsOf,
  specialDistrictsLevy,
} from '../budget/townFigures.ts';
import {
  DEMOGRAPHIC_SHARES,
  type DemographicShare,
  type MeasureEstimate,
  type PopulationCount,
} from '../data/demographics.ts';
import type { SourceId } from '../data/sources.ts';
import {
  LAST_GRADE_OF_HIGH_SCHOOL,
  type AppropriationCategory,
  type CensusIncome,
  type SchoolBudget,
  type SchoolSpendingCategory,
  type TownFacts,
} from '../data/townFacts.ts';

import {
  costFigureOf,
  costFigureValue,
  costMetricIds,
  describeCostFigure,
  type CostFigure,
  type CostMetricId,
} from './costMetrics.ts';

/** The name of a comparable fact about a town that is a word rather than a number. */
export type TraitMetricId = 'municipalityType' | 'county';

/** The name of a comparable number. Parameterized ids name one category or source of a family. */
export type NumberMetricId =
  | 'population'
  | 'landArea'
  | 'populationDensity'
  | 'medianHouseholdIncome'
  | 'medianFamilyIncome'
  | 'incomePerCapita'
  | 'medianAge'
  | 'householdSize'
  | 'householdCount'
  | 'populationChange'
  | `demographic:${DemographicShare}`
  | 'combinedBudgetTotal'
  | 'schoolBudgetTotal'
  | 'townBudgetTotal'
  | 'countyLevyTotal'
  | 'studentCount'
  | 'residentialTaxTotal'
  | 'specialDistrictsTotal'
  | 'condominiumsInLargeComplexes'
  | 'netDebt'
  | 'spendingPerResident'
  | 'propertyTaxPerResident'
  | 'residentialShareOfSpending'
  | `flowSource:${FlowSource}`
  | `body:${SpendingBody}`
  | 'studentShareOfResidents'
  | 'schoolSpendingPerStudent'
  | 'stateCostPerPupil'
  | 'schoolCountedPerStudent'
  | 'schoolOtherPerStudent'
  | `schoolCategory:${SchoolSpendingCategory}`
  | `schoolCategoryPerResident:${SchoolSpendingCategory}`
  | 'townResidentialShare'
  | 'schoolsResidentialShare'
  | `townCategory:${AppropriationCategory}`
  | 'housingShareOfTaxBase'
  | 'homesShareOfHousingTax'
  | 'apartmentsShareOfHousingTax'
  | 'homesShareOfResidents'
  | 'apartmentsShareOfResidents'
  | 'homesTaxPerResident'
  | 'apartmentsTaxPerResident'
  | 'levyPerResident'
  | `levyShare:${LevyBody}`
  | 'levyShareTownAndLibrary'
  | 'averageHomeBill'
  | 'averageSalePrice'
  | 'effectiveTaxRate'
  | 'taxBasePerResident'
  | 'debtShareOfValue'
  | CostMetricId;

/** The name of anything on the page that can be compared between towns. */
export type MetricId = NumberMetricId | TraitMetricId;

/**
 * How a metric's values are written: dollars ("$6,566"), large dollar totals ("$61.2M"), a percentage
 * ("62%"), a tax rate ("2.46%"), a count ("15,144"), an area ("2.8 square miles"), an age ("39.1"), an average
 * number of people ("2.78"), or a change ("+8%").
 */
export type MetricFormat =
  'money' | 'moneyCompact' | 'percent' | 'rate' | 'count' | 'area' | 'age' | 'averagePeople' | 'change';

/** One town's value for a metric, a number unless it is a trait, with the year and the sources it comes from. */
export type MetricReading<Value = number> = {
  value: Value;

  /** Whether the source gives only a limit that the value is above, e.g. a median income over $250,000. */
  isAbove?: boolean;
  year: string;
  sources: SourceId[];

  /** A short caveat about this town's value, e.g. that its town budget is missing. */
  caveat?: string;
};

/** What every metric has: its name and what it means. */
type MetricDescription = {
  /** A short name, e.g. "Spending per resident". */
  name: string;

  /** What the figure is, in a sentence or two. */
  definition: string;

  /** How the site works it out, if that is not plain from the definition. */
  method?: string;
};

/** A comparable number: what it is, and how to read it for a town. */
export type NumberMetric = MetricDescription & {
  kind: 'number';
  id: NumberMetricId;
  format: MetricFormat;

  /** The town's value, or null if the data for it is not collected. */
  read: (town: TownFacts) => MetricReading | null;
};

/** How many of the towns shown share the focal town's value of a trait. */
export type TraitMatch = { town: TownFacts; matching: number; shown: number };

/** A comparable fact that is a word, such as the town's county. */
export type TraitMetric = MetricDescription & {
  kind: 'trait';
  id: TraitMetricId;

  /** The town's value, as the drawer shows it, e.g. "Borough". */
  read: (town: TownFacts) => MetricReading<string>;

  /** A sentence saying how many of the towns shown share the focal town's value. */
  summarize: (match: TraitMatch) => string;
};

/** Anything on the page that can be compared between towns. */
export type Metric = NumberMetric | TraitMetric;

/** Writes a change as a whole percentage with its sign, e.g. "+8%". */
const CHANGE_FORMAT = new Intl.NumberFormat('en-US', {
  style: 'percent',
  maximumFractionDigits: 0,
  signDisplay: 'exceptZero',
});

/** Writes a value in a metric's format. */
export function formatMetric(format: MetricFormat, value: number): string {
  switch (format) {
    case 'money':
      return formatMoney(value);
    case 'moneyCompact':
      return formatMoneyCompact(value);
    case 'count':
      return Math.round(value).toLocaleString('en-US');
    case 'area':
      return `${value.toFixed(1)} square miles`;
    case 'percent':
      return formatPercent(value);
    case 'rate':
      return formatRate(value);
    case 'age':
      return value.toFixed(1);
    case 'averagePeople':
      return value.toFixed(2);
    case 'change':
      return CHANGE_FORMAT.format(value);
  }
}

/** A reading in its metric's format, e.g. "$158,052", or "over $250,000" if the source gives only that limit. */
export function formatReading(metric: NumberMetric, reading: MetricReading): string {
  return `${reading.isAbove ? 'over ' : ''}${formatMetric(metric.format, reading.value)}`;
}

/** A metric's value for a town, as text; null if its data is not collected. */
export function formattedValue(metric: Metric, town: TownFacts): string | null {
  if (metric.kind === 'trait') {
    return metric.read(town).value;
  }

  const reading = metric.read(town);

  return reading ? formatReading(metric, reading) : null;
}

// Each town's main diagram, worked out once.
const localFlows = new WeakMap<TownFacts, FlowGraph>();

/** A town's main diagram: all the bodies' money per resident. */
export function localFlowOf(town: TownFacts): FlowGraph {
  const cached = localFlows.get(town);
  if (cached) {
    return cached;
  }

  const graph = buildLocalFlow(town);
  localFlows.set(town, graph);

  return graph;
}

/** The years a town's school figures describe, e.g. "2025–26 school year", or the levy's year without a budget. */
export function schoolYearOf(town: TownFacts): string {
  return town.schools ? `${town.schools.schoolYear} school year` : String(town.levy.year);
}

/** The sources of what a town pays for schools: its districts' budgets, or the levy without one. */
export function schoolCostSources(town: TownFacts): SourceId[] {
  return town.schools
    ? schoolDistrictsOf(town).flatMap((district) => [...district.sources, ...(district.townShare?.sources ?? [])])
    : [...town.levy.sources];
}

/** A caveat for a town that has two school districts, or counts only its share of one it shares with other towns. */
function districtsCaveat(town: TownFacts): string | undefined {
  if (town.regionalSchools) {
    return `It counts two districts: ${schoolDistrictsOf(town)
      .map(({ district, townShare }) => (townShare ? `${formatPercent(townShare.value)} of ${district}` : district))
      .join(', and ')}.`;
  }

  const share = town.schools?.townShare;

  return share ? `It shares its school district, and pays ${formatPercent(share.value)} of its levy.` : undefined;
}

/** A caveat for a town where state aid pays part of its share of the county's levy. */
function countyAidCaveat({ levy }: TownFacts): string | undefined {
  return levy.countyStateAid > 0
    ? `State aid pays another ${formatMoneyCompact(levy.countyStateAid)} of its share, which is not counted.`
    : undefined;
}

/** Several caveats as one, or none if they are all missing. */
function joinedCaveats(...caveats: (string | null | undefined)[]): string | undefined {
  return caveats.filter((caveat) => caveat).join(' ') || undefined;
}

/** A caveat that names the budgets a town lacks, or none if it has both. */
function missingBudgetCaveat(town: TownFacts): string | undefined {
  if (town.schools && town.budget) {
    return undefined;
  }

  if (!town.schools && !town.budget) {
    return 'Its school and town budgets are not collected, so both count property tax only.';
  }

  return town.schools
    ? 'Its town budget is not collected, so its town counts property tax only.'
    : 'Its school budget is not collected, so its schools count property tax only.';
}

/**
 * The year and sources of a figure that combines a town's local budgets. A figure from the main diagram
 * is also split by kind of property and divided by residents; `isPerResident` is false for one that is
 * neither, and leaves those sources out.
 */
function localFlowProvenance(
  town: TownFacts,
  isPerResident = true,
): Pick<MetricReading, 'year' | 'sources' | 'caveat'> {
  const townYear = town.budget ? String(town.budget.year) : String(town.levy.year);

  return {
    year: `${town.schools?.schoolYear ?? town.levy.year} schools, ${townYear} town, ${town.levy.year} county`,
    sources: [
      ...new Set([
        ...schoolCostSources(town),
        ...(town.budget ?? town.levy).sources,
        ...town.levy.sources,
        ...(isPerResident ? [...town.taxBaseShares.sources, ...town.population.sources] : []),
      ]),
    ],
    caveat: joinedCaveats(missingBudgetCaveat(town), town.budget?.introducedNote),
  };
}

/** A reading of the main diagram, with its provenance. */
function fromLocalFlow(town: TownFacts, value: number): MetricReading {
  return { value, ...localFlowProvenance(town) };
}

/** A reading of one of a town's incomes, with its margin of error as the caveat, or null if it is not collected. */
function incomeReading(income: CensusIncome | null): MetricReading | null {
  if (!income) {
    return null;
  }

  return {
    value: income.value,
    isAbove: income.isCapped,
    year: `Census ${income.years}`,
    sources: [...income.sources],
    caveat:
      income.marginOfError === null
        ? `The Census does not publish a median above ${formatMoney(income.value)}.`
        : `The Census’s margin of error is ${formatMoney(income.marginOfError)} either way.`,
  };
}

/** A reading of a median or an average from the Census, or null if it is not collected. */
function measureReading(town: TownFacts, measure: MeasureEstimate | null): MetricReading | null {
  return (
    measure && {
      value: measure.value,
      year: `Census ${town.demographics.years}`,
      sources: [...measure.sources],
      caveat:
        measure.marginOfError === null
          ? undefined
          : `The Census’s margin of error is ${measure.marginOfError} either way.`,
    }
  );
}

/** The census that the change in population is counted from, the last one before 2020. */
const CHANGE_SINCE_YEAR = 2010;

/** A town's count at the census that the change is from, and its latest one, or null if it lacks either. */
export function populationChangeCounts(town: TownFacts): { from: PopulationCount; latest: PopulationCount } | null {
  const from = town.demographics.populationHistory.find((count) => count.year === CHANGE_SINCE_YEAR);
  const latest = town.demographics.populationHistory.at(-1);

  return from && latest && latest !== from ? { from, latest } : null;
}

/** The sum of some lines' amounts. */
function sumOf(lines: { amount: number }[]): number {
  return lines.reduce((sum, line) => sum + line.amount, 0);
}

/**
 * A reading of part of a school district's budget per student. Takes the town, and a function that gives the
 * amount from the budget. It is null if the budget or its enrollment is not collected.
 */
function perStudent(town: TownFacts, amountOf: (schools: SchoolBudget) => number): MetricReading | null {
  const schools = town.schools;
  if (!schools?.enrolled) {
    return null;
  }

  return {
    value: amountOf(schools) / schools.enrolled,
    year: schoolYearOf(town),
    sources: [...schools.sources],
    caveat: youngerStudentsCaveat(town),
  };
}

/** A caveat for figures about a town's own district, when a regional one teaches its older students. */
function youngerStudentsCaveat({ schools, regionalSchools }: TownFacts): string | undefined {
  return schools && regionalSchools
    ? `This covers only ${schools.district}, which teaches grades ${schools.grades}. Older students go to ${regionalSchools.district}.`
    : undefined;
}

/** Whether a town's district sends its older students to another district, and pays their tuition. */
function paysTuitionForOlderStudents({ schools, regionalSchools }: TownFacts): boolean {
  return !regionalSchools && schools !== null && (schools.lastGrade ?? 0) < LAST_GRADE_OF_HIGH_SCHOOL;
}

/** A caveat for costs that include tuition, for a district whose older students attend another district's schools. */
function sentStudentsCaveat(town: TownFacts): string | undefined {
  return paysTuitionForOlderStudents(town)
    ? `Its schools end at grade ${town.schools?.lastGrade}. Tuition for older students is counted, but the students are not.`
    : youngerStudentsCaveat(town);
}

/**
 * A note for the totals: a total grows with a town's size, so it compares towns' scale rather than
 * what they spend on each resident.
 */
const TOTAL_METHOD =
  'A total grows with the town’s size. To compare what towns spend on each resident, tap a figure per resident instead.';

/** How property tax is divided between those who pay it, which no source gives for each budget. */
const PROPERTY_TAX_SPLIT_METHOD =
  'Property tax is split between kinds of property by their shares of taxable value, since one tax rate applies to all of them. For special districts it is an estimate: garbage taxes are counted as paid by homes, and the others are split the same way.';

/** The state's list of municipalities, which gives each town's name, with its type, and its county. */
export const MUNICIPALITY_LIST: { year: string; sources: SourceId[] } = {
  year: '2026',
  sources: ['nj-dlgs/municipal-information/2026/statewide'],
};

/** The plural of each type of municipality. */
const MUNICIPALITY_TYPE_PLURALS: Record<string, string> = {
  borough: 'boroughs',
  township: 'townships',
  city: 'cities',
  town: 'towns',
  village: 'villages',
};

/** The metrics that are words rather than numbers. */
const TRAIT_METRICS: TraitMetric[] = [
  {
    kind: 'trait',
    id: 'municipalityType',
    name: 'Type of municipality',
    definition:
      'New Jersey has five types of municipality: borough, township, city, town, and village. The type is a legal category, and says little about a place’s size or the services it provides.',
    method:
      'The type is not the same as the form of government, such as a mayor and council or a council and manager. The form is not collected yet.',
    read: (town) => ({ value: `${town.kind.charAt(0).toUpperCase()}${town.kind.slice(1)}`, ...MUNICIPALITY_LIST }),
    summarize: ({ town, matching, shown }) => {
      const plural = MUNICIPALITY_TYPE_PLURALS[town.kind] ?? 'municipalities';
      if (matching === shown) {
        return `All ${shown} towns shown are ${plural}.`;
      }

      return matching === 1
        ? `${town.place} is the only ${town.kind} of the ${shown} towns shown.`
        : `${town.place} is one of ${matching} ${plural} among the ${shown} towns shown.`;
    },
  },
  {
    kind: 'trait',
    id: 'county',
    name: 'County',
    definition:
      'The county the town is in. Towns in the same county pay for the same county government, each by its share of the county’s property value.',
    read: (town) => ({ value: `${town.county} County`, ...MUNICIPALITY_LIST }),
    summarize: ({ town, matching, shown }) => {
      if (matching === shown) {
        return `All ${shown} towns shown are in ${town.county} County.`;
      }

      return matching === 1
        ? `${town.place} is the only one of the ${shown} towns shown in ${town.county} County.`
        : `${town.place} is one of ${matching} towns in ${town.county} County, of the ${shown} shown.`;
    },
  },
];

/** How the figures about residents and their homes are made. */
const SURVEY_METHOD =
  'An estimate from the American Community Survey, which asks a sample of residents over five years.';

/** The metrics with a fixed id, without their kind, which is always a number. */
const FIXED_METRICS: Omit<NumberMetric, 'kind'>[] = [
  {
    id: 'population',
    name: 'Population',
    definition: 'The number of people who live in the town, as the Census Bureau estimates it.',
    method: 'An estimate from the American Community Survey, averaged over five years, with a margin of error.',
    format: 'count',
    read: (town) => ({
      value: town.population.value,
      year: `Census ${town.population.years}`,
      sources: [...town.population.sources],
    }),
  },
  {
    id: 'landArea',
    name: 'Land area',
    definition: 'The area of the town’s land, without its water, as the Census Bureau measures it.',
    format: 'area',
    read: (town) => ({
      value: town.landArea.value,
      year: String(town.landArea.year),
      sources: [...town.landArea.sources],
    }),
  },
  {
    id: 'populationDensity',
    name: 'Residents per square mile',
    definition: 'The town’s population divided by its land area.',
    method:
      'Density affects costs: roads, pipes, and other services that cover the whole town are shared by more people in a denser one.',
    format: 'count',
    read: (town) => ({
      value: town.population.value / town.landArea.value,
      year: `Census ${town.population.years}, land area ${town.landArea.year}`,
      sources: [...town.population.sources, ...town.landArea.sources],
    }),
  },
  {
    id: 'medianHouseholdIncome',
    name: 'Median household income',
    definition:
      'The income in the middle of the town’s households: half have more in a year, and half have less. It counts everyone in the household, and people who live alone.',
    method: 'An estimate from the American Community Survey, in the dollars of the survey’s last year.',
    format: 'money',
    read: (town) => incomeReading(town.income.household),
  },
  {
    id: 'medianFamilyIncome',
    name: 'Median family income',
    definition:
      'The income in the middle of the town’s families: half have more in a year, and half have less. A family is two or more related people who live together, so people who live alone are not counted.',
    method: 'An estimate from the American Community Survey, in the dollars of the survey’s last year.',
    format: 'money',
    read: (town) => incomeReading(town.income.family),
  },
  {
    id: 'incomePerCapita',
    name: 'Income per person',
    definition:
      'All the income of the town’s residents in a year, divided by the number of residents, children included.',
    method: 'An estimate from the American Community Survey, in the dollars of the survey’s last year.',
    format: 'money',
    read: (town) => incomeReading(town.income.perCapita),
  },
  {
    id: 'medianAge',
    name: 'Median age',
    definition: 'The age that half of the town’s residents are younger than, and half are older than.',
    method: SURVEY_METHOD,
    format: 'age',
    read: (town) => measureReading(town, town.demographics.medianAge),
  },
  {
    id: 'householdSize',
    name: 'People per household',
    definition:
      'The average number of people in a household, which is everyone who lives in one home, whether or not they are related.',
    method: SURVEY_METHOD,
    format: 'averagePeople',
    read: (town) => measureReading(town, town.demographics.householdSize),
  },
  {
    id: 'householdCount',
    name: 'Households',
    definition:
      'The number of households in the town. A household is everyone who lives in one home, whether or not they are related.',
    method: SURVEY_METHOD,
    format: 'count',
    read: (town) => {
      const households = town.demographics.shares.marriedCouples;

      return (
        households && {
          value: householdCount(town),
          year: `Census ${town.demographics.years}`,
          sources: [...households.sources],
        }
      );
    },
  },
  {
    id: 'populationChange',
    name: `Change in population since ${CHANGE_SINCE_YEAR}`,
    definition: `How much the town’s population has grown or shrunk between the ${CHANGE_SINCE_YEAR} census and the Census Bureau’s latest estimate.`,
    format: 'change',
    read: (town) => {
      const counts = populationChangeCounts(town);

      return (
        counts && {
          value: counts.latest.population / counts.from.population - 1,
          year: `${counts.from.year} to ${counts.latest.year}`,
          sources: [...new Set([...counts.from.sources, ...counts.latest.sources])],
        }
      );
    },
  },
  {
    id: 'combinedBudgetTotal',
    name: 'Local government, all combined',
    definition:
      'The budgets of the town’s schools and its own government, plus what its property owners pay in tax to the county and to any special districts, such as fire districts. The two budgets count all their funding, including state aid and grants, so this is more than the town’s property tax.',
    method: `No document prints this total: munibudget adds it up. It leaves out the other revenue of the county and the special districts, and any utility or pool with a budget of its own. The parts cover different years, because schools budget by school year. ${TOTAL_METHOD}`,
    format: 'moneyCompact',
    read: (town) => ({ value: combinedLocalBudget(town), ...localFlowProvenance(town, false) }),
  },
  {
    id: 'schoolBudgetTotal',
    name: 'School district budget',
    definition:
      'The school district’s whole budget for the school year: all its funds (operating, grants and debt), with money moved between them counted once. A town in a district that several towns share counts its share, and a town with two districts counts both.',
    method: TOTAL_METHOD,
    format: 'moneyCompact',
    read: (town) =>
      town.schools
        ? {
            value: schoolCost(town),
            year: schoolYearOf(town),
            sources: schoolCostSources(town),
            caveat: districtsCaveat(town),
          }
        : null,
  },
  {
    id: 'townBudgetTotal',
    name: 'Town budget',
    definition:
      'The town’s own budget for the year, as it was adopted, including its library. A budget has to balance, so this is both what it plans to spend and all the funding it expects.',
    method: `It leaves out any utility with a budget of its own, such as a water system, a parking lot, or a pool. ${TOTAL_METHOD}`,
    format: 'moneyCompact',
    read: (town) =>
      town.budget
        ? {
            value: town.budget.total,
            year: String(town.budget.year),
            sources: [...town.budget.sources],
            caveat: town.budget.introducedNote ?? undefined,
          }
        : null,
  },
  {
    id: 'countyLevyTotal',
    name: 'Share of county property tax',
    definition:
      'The property tax the town’s owners pay to the county in a year. Each town pays a share of the county’s levy by its property value.',
    method: TOTAL_METHOD,
    format: 'moneyCompact',
    read: (town) => ({
      value: town.levy.county,
      year: String(town.levy.year),
      sources: [...town.levy.sources],
      caveat: countyAidCaveat(town),
    }),
  },
  {
    id: 'studentCount',
    name: 'Students',
    definition: 'The school district’s students on roll in the school year, as the district estimated in its budget.',
    format: 'count',
    read: (town) =>
      town.schools?.enrolled
        ? {
            value: town.schools.enrolled,
            year: schoolYearOf(town),
            sources: [...town.schools.sources],
            caveat: joinedCaveats(
              town.schools.townShare && 'This counts the whole district, which it shares with other towns.',
              youngerStudentsCaveat(town),
            ),
          }
        : null,
  },
  {
    id: 'residentialTaxTotal',
    name: 'Property tax on housing',
    definition:
      'All the property tax paid on houses, condominiums, and apartment buildings in a year, for the schools, the town, and the county.',
    method: TOTAL_METHOD,
    format: 'moneyCompact',
    read: (town) => ({
      value: residentialTaxFigures(town).residentialTax,
      year: `${town.levy.year} levy, ${town.taxBaseShares.year} tax list`,
      sources: [...town.levy.sources, ...town.taxBaseShares.sources],
    }),
  },
  {
    id: 'specialDistrictsTotal',
    name: 'Special district levies',
    definition:
      'What special districts levy in the town: taxes for one service, such as fire protection, trash collection, or a business area’s upkeep, charged only in the district and on top of the general tax bill.',
    method: TOTAL_METHOD,
    format: 'moneyCompact',
    read: (town) => ({
      value: specialDistrictsLevy(town),
      year: String(town.levy.year),
      sources: [...town.levy.sources],
    }),
  },
  {
    id: 'condominiumsInLargeComplexes',
    name: 'Condominium units in complexes of five or more',
    definition:
      'Condominium units in complexes of five or more units. They are taxed as homes, but the Census may count their residents as living in apartment buildings.',
    format: 'count',
    read: (town) =>
      town.condominiums && {
        value: town.condominiums.unitsInLargeComplexes,
        year: String(town.taxBaseShares.year),
        sources: [...town.condominiums.sources],
      },
  },
  {
    id: 'netDebt',
    name: 'Net debt',
    definition:
      'The town’s debt, less what the law lets it deduct, such as debt for school buildings and self-supporting utilities.',
    method: TOTAL_METHOD,
    format: 'moneyCompact',
    read: (town) =>
      town.debt ? { value: town.debt.netDebt, year: String(town.debt.year), sources: [...town.debt.sources] } : null,
  },
  {
    id: 'spendingPerResident',
    name: 'Spending per resident',
    definition:
      'What local government spends on the town in a year, divided by its residents: the whole budget of the school district, or of both if the town has two, the town’s budget with its library, the town’s share of county property tax, and the levies of any special districts that residents pay for, such as fire districts. Business improvement districts are left out, because businesses appear to pay for them.',
    method:
      'School budgets run on a school year, and town and county budgets on a calendar year, so they come from different years.',
    format: 'money',
    read: (town) => fromLocalFlow(town, localFlowOf(town).totalPerResident),
  },
  {
    id: 'propertyTaxPerResident',
    name: 'Property tax per resident',
    definition:
      'The property tax that pays for the spending of the schools, the town, the county, and any special districts that residents pay for, divided by the town’s residents.',
    format: 'money',
    read: (town) => fromLocalFlow(town, propertyTaxPerResident(localFlowOf(town))),
  },
  {
    id: 'residentialShareOfSpending',
    name: 'Share paid by property tax on homes and apartments',
    definition:
      'The part of the spending of the schools, the town, the county, and any special districts that residents pay for that property tax on houses, condominiums, and apartment buildings pays.',
    method: PROPERTY_TAX_SPLIT_METHOD,
    format: 'percent',
    read: (town) => {
      const graph = localFlowOf(town);
      const residential = sumOf(graph.links.filter(isResidentialLink).map((link) => ({ amount: link.perResident })));

      return fromLocalFlow(town, residential / graph.totalPerResident);
    },
  },
  {
    id: 'studentShareOfResidents',
    name: 'Students as a share of residents',
    definition:
      'The school district’s students on roll, as a share of the town’s residents. A town with more of its residents in school spends more per resident on schools, even at the same cost per student.',
    format: 'percent',
    read: (town) =>
      // A shared district's students are not counted by town, so they cannot be set against its residents.
      town.schools?.enrolled && !town.schools.townShare
        ? {
            value: town.schools.enrolled / town.population.value,
            year: schoolYearOf(town),
            sources: [...town.schools.sources, ...town.population.sources],
            caveat: paysTuitionForOlderStudents(town)
              ? `Its schools end at grade ${town.schools.lastGrade}, so older students are not counted.`
              : youngerStudentsCaveat(town),
          }
        : null,
  },
  {
    id: 'schoolSpendingPerStudent',
    name: 'School spending per student, all costs',
    definition:
      'The school district’s whole budget for the year, divided by its students: everything it spends, including debt payments, building projects, buses, and grant-funded programs.',
    format: 'money',
    read: (town) => {
      const reading = perStudent(town, (schools) => schools.total);

      return reading && { ...reading, caveat: sentStudentsCaveat(town) };
    },
  },
  {
    id: 'stateCostPerPupil',
    name: 'The state’s cost per pupil',
    definition:
      'The New Jersey Department of Education’s budgetary cost per pupil, from its Taxpayers’ Guide to Education Spending. It leaves out costs that depend on when a district built, how far its students travel, and how many it places elsewhere, so that districts can be compared.',
    format: 'money',
    read: (town) =>
      town.schools?.costPerPupil
        ? {
            value: town.schools.costPerPupil.value,
            year: schoolYearOf(town),
            sources: [...town.schools.costPerPupil.sources],
            caveat: youngerStudentsCaveat(town),
          }
        : null,
  },
  {
    id: 'schoolCountedPerStudent',
    name: 'School costs the state counts, per student',
    definition:
      'The parts of the school district’s budget that the state counts in its cost per pupil, divided by its students: classroom instruction, special education, student support, administration, buildings, benefits, and other.',
    method:
      'Worked out from the district’s budget, so it can differ from the state’s own figure, which uses the state’s count of students and its own accounts.',
    format: 'money',
    read: (town) => perStudent(town, (schools) => sumOf(groupByStateCost(schools.spending).countedByState)),
  },
  {
    id: 'schoolOtherPerStudent',
    name: 'School costs the state leaves out, per student',
    definition:
      'The parts of the school district’s budget that the state leaves out of its cost per pupil, divided by its students: debt payments, building projects, buses, tuition for students placed elsewhere, and grant-funded programs.',
    format: 'money',
    read: (town) => {
      const reading = perStudent(town, (schools) => sumOf(groupByStateCost(schools.spending).leftOutByState));

      return reading && { ...reading, caveat: sentStudentsCaveat(town) };
    },
  },
  {
    id: 'schoolsResidentialShare',
    name: 'Share of the schools’ cost paid by property tax on homes and apartments',
    definition:
      'The part of what the town’s schools cost that property tax on houses, condominiums, and apartment buildings pays. The rest comes from other property, the state, savings, and grants.',
    method: PROPERTY_TAX_SPLIT_METHOD,
    format: 'percent',
    read: (town) =>
      town.schools && {
        value: residentialShareOf(localFlowOf(town), bodyId('schools')),
        year: schoolYearOf(town),
        sources: [...schoolCostSources(town), ...town.taxBaseShares.sources],
        caveat: districtsCaveat(town),
      },
  },
  {
    id: 'townResidentialShare',
    name: 'Share of the town’s budget paid by property tax on homes and apartments',
    definition:
      'The part of the town’s own budget, with its library, that property tax on houses, condominiums, and apartment buildings pays.',
    format: 'percent',
    read: (town) => {
      if (!town.budget) {
        return null;
      }

      const graph = buildBudgetFlow(town.budget, town.taxBaseShares, town.population.value);

      return {
        value: residentialShareOf(graph, BUDGET_ID),
        year: String(town.budget.year),
        sources: [...town.budget.sources, ...town.taxBaseShares.sources],
      };
    },
  },
  {
    id: 'housingShareOfTaxBase',
    name: 'Housing’s share of taxable value',
    definition:
      'The share of the town’s taxable property value that is housing: houses, condominiums, and apartment buildings. Since one tax rate applies to all property, housing pays this share of all property tax.',
    format: 'percent',
    read: (town) => ({
      value: town.taxBaseShares.homes + town.taxBaseShares.apartments,
      year: String(town.taxBaseShares.year),
      sources: [...town.taxBaseShares.sources],
    }),
  },
  {
    id: 'apartmentsShareOfHousingTax',
    name: 'Share of housing’s property tax paid on apartment buildings',
    definition:
      'Of the property tax paid on housing, the share paid on buildings with five or more apartments. The rest is paid on homes.',
    format: 'percent',
    read: (town) => ({
      value: residentialTaxFigures(town).apartmentsShareOfTax,
      year: String(town.taxBaseShares.year),
      sources: [...town.taxBaseShares.sources],
    }),
  },
  {
    id: 'apartmentsShareOfResidents',
    name: 'Share of residents living in apartment buildings',
    definition:
      'The share of residents of housing who live in buildings with five or more units. The rest live in buildings with one to four.',
    format: 'percent',
    read: (town) => ({
      value: residentialTaxFigures(town).apartmentsShareOfResidents,
      year: `Census ${town.residents.years}`,
      sources: [...town.residents.sources],
    }),
  },
  {
    id: 'levyShareTownAndLibrary',
    name: 'Share of property tax for the town and its library',
    definition: 'The part of the town’s property tax levy that pays for the town’s own budget, with its library.',
    format: 'percent',
    read: (town) => ({
      value: (town.levy.town + town.levy.library) / town.levy.total,
      year: String(town.levy.year),
      sources: [...town.levy.sources],
    }),
  },
  {
    id: 'homesShareOfHousingTax',
    name: 'Share of housing’s property tax paid on homes',
    definition:
      'Of the property tax paid on housing, the share paid on homes: houses with one to four units, and condominium units. The rest is paid on apartment buildings.',
    format: 'percent',
    read: (town) => ({
      value: residentialTaxFigures(town).homesShareOfTax,
      year: String(town.taxBaseShares.year),
      sources: [...town.taxBaseShares.sources],
    }),
  },
  {
    id: 'homesShareOfResidents',
    name: 'Share of residents living in homes',
    definition:
      'The share of residents of housing who live in buildings with one to four units. The rest live in buildings with five or more.',
    format: 'percent',
    read: (town) => ({
      value: residentialTaxFigures(town).homesShareOfResidents,
      year: `Census ${town.residents.years}`,
      sources: [...town.residents.sources],
    }),
  },
  {
    id: 'homesTaxPerResident',
    name: 'Property tax on homes, per resident of a home',
    definition:
      'All property tax paid on homes (for the schools, the town, and the county), divided by the residents who live in homes.',
    format: 'money',
    read: (town) => ({
      value: residentialTaxFigures(town).homesTaxPerResident,
      year: `${town.levy.year} levy, Census ${town.residents.years}`,
      sources: [...town.levy.sources, ...town.taxBaseShares.sources, ...town.residents.sources],
    }),
  },
  {
    id: 'apartmentsTaxPerResident',
    name: 'Property tax on apartment buildings, per resident of one',
    definition:
      'All property tax paid on apartment buildings (for the schools, the town, and the county), divided by the residents who live in them. Apartment owners pay it, and some of it reaches tenants through rent.',
    format: 'money',
    read: (town) => ({
      value: residentialTaxFigures(town).apartmentsTaxPerResident,
      year: `${town.levy.year} levy, Census ${town.residents.years}`,
      sources: [...town.levy.sources, ...town.taxBaseShares.sources, ...town.residents.sources],
    }),
  },
  {
    id: 'levyPerResident',
    name: 'Property tax levied per resident',
    definition:
      'All the property tax levied in the town in a year, for the schools, the town, the county, and the library, divided by its residents.',
    format: 'money',
    read: (town) => ({
      value: town.levy.total / town.population.value,
      year: String(town.levy.year),
      sources: [...town.levy.sources, ...town.population.sources],
    }),
  },
  {
    id: 'averageHomeBill',
    name: 'Average tax bill on a home',
    definition: 'The property tax bill on the town’s average home: its average assessment times its tax rate.',
    format: 'money',
    read: (town) =>
      town.typicalHome.averageBill && {
        value: town.typicalHome.averageBill.value,
        year: String(town.typicalHome.averageBill.year),
        sources: [...town.typicalHome.averageBill.sources],
      },
  },
  {
    id: 'averageSalePrice',
    name: 'Average sale price of a home',
    definition: 'The average price homes in the town sold for.',
    format: 'money',
    read: (town) =>
      town.typicalHome.averageSalePrice
        ? {
            value: town.typicalHome.averageSalePrice.value,
            year: String(town.typicalHome.averageSalePrice.year),
            sources: [...town.typicalHome.averageSalePrice.sources],
          }
        : null,
  },
  {
    id: 'effectiveTaxRate',
    name: 'Tax rate on market value',
    definition:
      'The share of a property’s market value paid in property tax each year. Towns assess property at different fractions of its market value, so this is the rate to compare, not the printed one.',
    format: 'rate',
    read: (town) => ({
      value: town.typicalHome.effectiveRate.value,
      year: String(town.typicalHome.effectiveRate.year),
      sources: [...town.typicalHome.effectiveRate.sources],
    }),
  },
  {
    id: 'taxBasePerResident',
    name: 'Tax base per resident',
    definition:
      'The state’s estimate of the market value of all the town’s taxable property, divided by its residents. A town with more value per resident raises the same money at a lower rate.',
    format: 'money',
    read: (town) => {
      const latest = town.equalizedValuePerResident.at(-1);

      return latest
        ? {
            value: latest.value,
            year: String(latest.year),
            sources: [...latest.sources, ...town.population.sources],
          }
        : null;
    },
  },
  {
    id: 'debtShareOfValue',
    name: 'Net debt as a share of property value',
    definition:
      'The town’s net debt, as a share of the average market value of its taxable property over three years. State law limits it to 3.5%.',
    format: 'rate',
    read: (town) =>
      town.debt
        ? { value: town.debt.shareOfEqualizedValue, year: String(town.debt.year), sources: [...town.debt.sources] }
        : null,
  },
];

/** A metric for one source of the main diagram, per resident. */
function flowSourceMetric(source: FlowSource): NumberMetric {
  return {
    kind: 'number',
    id: `flowSource:${source}`,
    name: `${SOURCE_LABELS[source].name}, per resident`,
    definition: SOURCE_LABELS[source].description,
    method: `Across the schools, the town, the county, and any special districts that residents pay for, divided by the town’s residents.${
      source === 'residential' || source === 'nonResidential' ? ` ${PROPERTY_TAX_SPLIT_METHOD}` : ''
    }`,
    format: 'money',
    read: (town) => fromLocalFlow(town, sourcePerResident(localFlowOf(town), source)),
  };
}

/** What each body's per-resident metric says it covers. */
const BODY_DEFINITIONS: Record<SpendingBody, string> = {
  schools:
    'The school district’s whole budget for the school year, or both budgets for a town with two districts, divided by the town’s residents.',
  town: 'The town’s own budget for the year, with its library, divided by its residents.',
  county:
    'The town’s share of the county’s property tax, divided by its residents. The county’s other revenue is not counted.',
  districts:
    'What the town’s special districts levy, such as fire and garbage districts, divided by all of its residents. Each is a tax for one service, charged only in the district. Business improvement districts are left out, because businesses appear to pay for them.',
};

/** The year and sources of one body's figure in a town's main diagram. */
export function bodyProvenance(
  town: TownFacts,
  body: SpendingBody,
): Pick<MetricReading, 'year' | 'sources' | 'caveat'> {
  switch (body) {
    case 'schools':
      return {
        year: schoolYearOf(town),
        sources: [...schoolCostSources(town), ...town.population.sources],
        caveat: town.schools
          ? districtsCaveat(town)
          : 'Its school budget is not collected, so this is its school property tax only.',
      };
    case 'town':
      return town.budget
        ? {
            year: String(town.budget.year),
            sources: [...town.budget.sources, ...town.population.sources],
            caveat: town.budget.introducedNote ?? undefined,
          }
        : {
            year: String(town.levy.year),
            sources: [...town.levy.sources, ...town.population.sources],
            caveat: 'Its town budget is not collected, so this is its town property tax only.',
          };
    case 'county':
      return {
        year: String(town.levy.year),
        sources: [...town.levy.sources, ...town.population.sources],
        caveat: countyAidCaveat(town),
      };
    case 'districts':
      return {
        year: String(town.levy.year),
        sources: [...town.levy.sources, ...town.population.sources],
        caveat: town.levy.districts.some((district) => district.kind === 'improvement')
          ? 'Its business improvement districts are not counted.'
          : undefined,
      };
  }
}

/** A metric for one body of the main diagram, per resident. */
function bodyMetric(body: SpendingBody): NumberMetric {
  return {
    kind: 'number',
    id: `body:${body}`,
    name: body === 'districts' ? 'Special districts, per resident' : `${BODY_NAMES[body]}, per resident`,
    definition: BODY_DEFINITIONS[body],
    format: 'money',
    read: (town) => ({ value: bodyPerResident(localFlowOf(town), body), ...bodyProvenance(town, body) }),
  };
}

/** The categories that the districts' schools spend their own budgets on, so that a district's budget lacks part of them. */
const SPENT_BY_SCHOOLS = new Set<SchoolSpendingCategory>([
  'instruction',
  'specialEducation',
  'studentSupport',
  'administration',
  'buildings',
  'benefits',
]);

/** What a category's figure for a town leaves out because its schools have budgets of their own, or undefined for nothing. */
function schoolBudgetsCaveat(town: TownFacts, category: SchoolSpendingCategory): string | undefined {
  const share = passedToSchoolsShare(town);

  return share > 0 && SPENT_BY_SCHOOLS.has(category)
    ? `Its district passes ${formatPercent(share)} of the schools’ money on to each school to spend, which is not counted here, so this is too low.`
    : undefined;
}

/** Joins what there is to say about a figure; undefined if there is nothing. */
function joinCaveats(...caveats: (string | undefined)[]): string | undefined {
  return caveats.filter((caveat) => caveat !== undefined).join(' ') || undefined;
}

/** A metric for one category of school spending, per student. */
function schoolCategoryMetric(category: SchoolSpendingCategory): NumberMetric {
  const label = SCHOOL_SPENDING_LABELS[category];

  return {
    kind: 'number',
    id: `schoolCategory:${category}`,
    name: `${label.name}, per student`,
    definition: `${label.description} ${
      LEFT_OUT_OF_STATE_COST.has(category)
        ? 'The state leaves this out of its cost per pupil.'
        : 'The state counts this in its cost per pupil.'
    }`,
    format: 'money',
    read: (town) => {
      const reading = perStudent(town, (schools) =>
        sumOf(schools.spending.filter((line) => line.category === category)),
      );

      return reading && { ...reading, caveat: joinCaveats(reading.caveat, schoolBudgetsCaveat(town, category)) };
    },
  };
}

/**
 * What one category of the schools' spending comes to for each resident, in every district the town pays for. Beside
 * the figure per student, it shows what the category costs the town, which also depends on how many students it has.
 */
function schoolCategoryPerResidentMetric(category: SchoolSpendingCategory): NumberMetric {
  const label = SCHOOL_SPENDING_LABELS[category];

  return {
    kind: 'number',
    id: `schoolCategoryPerResident:${category}`,
    name: `Schools: ${label.name}, per resident`,
    definition: `${label.description} It is divided by the town’s residents, so a town with more students spends more at the same cost per student.`,
    format: 'money',
    read: (town) => {
      const cost = schoolCategoryCost(town, category);

      if (cost === null) {
        return null;
      }

      const provenance = bodyProvenance(town, 'schools');

      return {
        value: cost / town.population.value,
        ...provenance,
        caveat: joinCaveats(provenance.caveat, schoolBudgetsCaveat(town, category)),
      };
    },
  };
}

/** A metric for one category of the town's budget, per resident. */
function townCategoryMetric(category: AppropriationCategory): NumberMetric {
  const label = APPROPRIATION_LABELS[category];

  return {
    kind: 'number',
    id: `townCategory:${category}`,
    name: `Town: ${label.name}, per resident`,
    definition: label.description,
    format: 'money',
    read: (town) =>
      town.budget
        ? {
            value:
              sumOf(town.budget.appropriations.filter((line) => line.category === category)) / town.population.value,
            year: String(town.budget.year),
            sources: [...town.budget.sources, ...town.population.sources],
          }
        : null,
  };
}

/** The service that a figure in the stacked bars is about, or null for one that covers all of them. */
function bodyOfFigure({ scope, part }: CostFigure): SpendingBody | null {
  return scope === 'all' ? (SPENDING_BODIES.find((body) => body === part) ?? null) : scope;
}

/** The year and sources of a figure in the stacked bars. */
export function costFigureProvenance(
  town: TownFacts,
  figure: CostFigure,
): Pick<MetricReading, 'year' | 'sources' | 'caveat'> {
  const body = bodyOfFigure(figure);

  // A share of all the services depends on every one of them.
  if (body === null || (figure.scope === 'all' && figure.measure === 'share')) {
    return localFlowProvenance(town);
  }

  const isPropertyTax = figure.part === 'homes' || figure.part === 'businesses';
  const taxBaseSources = isPropertyTax ? town.taxBaseShares.sources : [];
  if (figure.measure === 'student') {
    return {
      year: schoolYearOf(town),
      sources: [...(town.schools?.sources ?? []), ...taxBaseSources],
      caveat: youngerStudentsCaveat(town),
    };
  }

  const provenance = bodyProvenance(town, body);

  return { ...provenance, sources: [...provenance.sources, ...taxBaseSources] };
}

/** The share of residents in group quarters above which a cost for each household needs a caveat. */
const MANY_IN_GROUP_QUARTERS = 0.1;

/** Whether so many of a town's residents live in group quarters that its cost for each household looks high. */
export function hasManyInGroupQuarters(town: TownFacts): boolean {
  return groupQuartersShare(town) > MANY_IN_GROUP_QUARTERS;
}

/** A caveat for a cost for each household in a town where many residents live in none, or undefined for other towns. */
function groupQuartersCaveat(town: TownFacts): string | undefined {
  return hasManyInGroupQuarters(town)
    ? `About ${formatPercent(groupQuartersShare(town))} of its residents live in places such as dormitories and nursing homes, which are not households, so its cost per household looks high.`
    : undefined;
}

/** The categories of school spending that a figure in the stacked bars counts, none if it is not about them. */
function schoolCategoriesOf({ scope, part, detail }: CostFigure): SchoolSpendingCategory[] {
  if (scope === 'all') {
    return part === 'schools' && detail !== null ? [detail as SchoolSpendingCategory] : [];
  }

  if (scope !== 'schools') {
    return [];
  }

  const categories = USE_GROUPS.schools.find((group) => group.key === part)?.categories ?? [];

  return (
    detail === null ? categories : categories.filter((category) => category === detail)
  ) as SchoolSpendingCategory[];
}

/** A metric for one number in the stacked bars (see `costMetrics.ts`). */
function costMetric(parameter: string): NumberMetric {
  const figure = costFigureOf(parameter);

  return {
    kind: 'number',
    id: `cost:${parameter}`,
    ...describeCostFigure(figure),
    method: figure.part === 'homes' || figure.part === 'businesses' ? PROPERTY_TAX_SPLIT_METHOD : undefined,
    format: figure.measure === 'share' ? 'percent' : 'money',
    read: (town) => {
      const value = costFigureValue(town, figure);
      if (value === null) {
        return null;
      }

      const provenance = costFigureProvenance(town, figure);
      const hiddenCategory = schoolCategoriesOf(figure).find((category) => SPENT_BY_SCHOOLS.has(category));

      const isPerHousehold = figure.measure === 'household';

      return {
        value,
        ...provenance,
        sources: isPerHousehold
          ? [...provenance.sources, ...(metricFor('householdCount').read(town)?.sources ?? [])]
          : provenance.sources,
        caveat: joinCaveats(
          provenance.caveat,
          isPerHousehold ? groupQuartersCaveat(town) : undefined,
          hiddenCategory && schoolBudgetsCaveat(town, hiddenCategory),
        ),
      };
    },
  };
}

/** A metric for one body's share of the property tax levy. */
function levyShareMetric(body: LevyBody): NumberMetric {
  return {
    kind: 'number',
    id: `levyShare:${body}`,
    name: `Share of property tax for ${LEVY_BODY_LABELS[body].name.toLowerCase()}`,
    definition: LEVY_BODY_LABELS[body].description,
    format: 'percent',
    read: (town) => ({
      value: town.levy[body] / town.levy.total,
      year: String(town.levy.year),
      sources: [...town.levy.sources],
    }),
  };
}

/** The name and meaning of each share of a town's residents, households or homes. */
export const DEMOGRAPHIC_LABELS: Record<DemographicShare, { name: string; description: string }> = {
  under18: { name: 'Under 18', description: 'The share of residents who are younger than 18.' },
  from18To24: { name: '18 to 24', description: 'The share of residents who are 18 to 24 years old.' },
  from25To44: { name: '25 to 44', description: 'The share of residents who are 25 to 44 years old.' },
  from45To64: { name: '45 to 64', description: 'The share of residents who are 45 to 64 years old.' },
  over65: { name: '65 and older', description: 'The share of residents who are 65 or older.' },
  white: { name: 'White', description: 'The share of residents who are White alone, and not Hispanic or Latino.' },
  asian: { name: 'Asian', description: 'The share of residents who are Asian alone, and not Hispanic or Latino.' },
  black: {
    name: 'Black',
    description: 'The share of residents who are Black or African American alone, and not Hispanic or Latino.',
  },
  hispanic: {
    name: 'Hispanic or Latino',
    description: 'The share of residents who are Hispanic or Latino, of any race.',
  },
  twoOrMoreRaces: {
    name: 'Two or more races',
    description: 'The share of residents who are of two or more races, and not Hispanic or Latino.',
  },
  otherRace: {
    name: 'Another race',
    description:
      'The share of residents who are American Indian, Alaska Native, Native Hawaiian, Pacific Islander, or of some other race alone, and not Hispanic or Latino.',
  },
  marriedCouples: {
    name: 'Married couples',
    description: 'The share of households that are a married couple, with or without children or other relatives.',
  },
  otherFamilies: {
    name: 'Other families',
    description:
      'The share of households whose members are related but are not a married couple, such as a single parent with children.',
  },
  livingAlone: { name: 'People living alone', description: 'The share of households that are one person.' },
  otherHouseholds: {
    name: 'Unrelated people',
    description: 'The share of households of two or more people who are not related, such as unmarried partners.',
  },
  withChildren: {
    name: 'Households with children',
    description: 'The share of households with at least one person younger than 18.',
  },
  over65LivingAlone: {
    name: 'People 65 or older living alone',
    description: 'The share of households that are one person who is 65 or older.',
  },
  ownerOccupied: {
    name: 'Homes that residents own',
    description: 'The share of occupied homes, apartments included, that someone living there owns.',
  },
  renterOccupied: {
    name: 'Homes that residents rent',
    description: 'The share of occupied homes, apartments included, whose residents rent them.',
  },
  vacantHomes: {
    name: 'Vacant homes',
    description:
      'The share of all homes, apartments included, that nobody lives in. It includes homes that are for sale or rent, and those used only part of the year.',
  },
  peopleInPoverty: {
    name: 'People in poverty',
    description:
      'The share of residents whose household’s income is below the federal poverty level, which depends on its size. It leaves out people in college dormitories and institutions.',
  },
  familiesInPoverty: {
    name: 'Families in poverty',
    description: 'The share of families whose income is below the federal poverty level, which depends on their size.',
  },
};

/** The number of percentage points in a whole. */
const PERCENTAGE_POINTS = 100;

/** A metric for one share of the town's residents, households or homes. */
function demographicMetric(share: DemographicShare): NumberMetric {
  const label = DEMOGRAPHIC_LABELS[share];

  return {
    kind: 'number',
    id: `demographic:${share}`,
    name: label.name,
    definition: label.description,
    method: SURVEY_METHOD,
    format: 'percent',
    read: (town) => {
      const estimate = town.demographics.shares[share];

      return (
        estimate && {
          value: estimate.share,
          year: `Census ${town.demographics.years}`,
          sources: [...estimate.sources],
          caveat:
            estimate.marginOfError > 0
              ? `The margin of error is ${(estimate.marginOfError * PERCENTAGE_POINTS).toFixed(1)} percentage points either way.`
              : undefined,
        }
      );
    },
  };
}

/** The family of a parameterized id, and its parameter, e.g. `schoolCategory` and `instruction`. */
export function splitId(id: MetricId): [string, string] {
  const colon = id.indexOf(':');

  return colon < 0 ? [id, ''] : [id.slice(0, colon), id.slice(colon + 1)];
}

/** The metric an id names, a `NumberMetric` unless the id is a trait's. Throws for an id that names no metric, which is a mistake in the page's code. */
export function metricFor(id: NumberMetricId): NumberMetric;
export function metricFor(id: MetricId): Metric;
export function metricFor(id: MetricId): Metric {
  const trait = TRAIT_METRICS.find((candidate) => candidate.id === id);
  if (trait) {
    return trait;
  }

  const [family, parameter] = splitId(id);
  switch (family) {
    case 'flowSource':
      return flowSourceMetric(parameter as FlowSource);
    case 'body':
      return bodyMetric(parameter as SpendingBody);
    case 'schoolCategory':
      return schoolCategoryMetric(parameter as SchoolSpendingCategory);
    case 'schoolCategoryPerResident':
      return schoolCategoryPerResidentMetric(parameter as SchoolSpendingCategory);
    case 'townCategory':
      return townCategoryMetric(parameter as AppropriationCategory);
    case 'demographic':
      return demographicMetric(parameter as DemographicShare);
    case 'cost':
      return costMetric(parameter);
    case 'levyShare':
      return levyShareMetric(parameter as LevyBody);
  }

  const metric = FIXED_METRICS.find((candidate) => candidate.id === id);
  if (!metric) {
    throw new Error(`No metric is named ${id}.`);
  }

  return { ...metric, kind: 'number' };
}

/** The id of every metric there is, including each member of the parameterized families. */
export function allMetricIds(): MetricId[] {
  return [
    ...TRAIT_METRICS.map((metric) => metric.id),
    ...FIXED_METRICS.map((metric) => metric.id),
    ...FLOW_SOURCES.map((source): MetricId => `flowSource:${source}`),
    ...SPENDING_BODIES.map((body): MetricId => `body:${body}`),
    ...idsOf('schoolCategory', SCHOOL_SPENDING_LABELS),
    ...idsOf('schoolCategoryPerResident', SCHOOL_SPENDING_LABELS),
    ...idsOf('townCategory', APPROPRIATION_LABELS),
    ...idsOf('levyShare', LEVY_BODY_LABELS),
    ...DEMOGRAPHIC_SHARES.map((share): MetricId => `demographic:${share}`),
    ...costMetricIds(),
  ];
}

/** The ids of a family of metrics whose members have the given labels. */
function idsOf<Family extends string, Member extends string>(
  family: Family,
  labels: Record<Member, unknown>,
): `${Family}:${Member}`[] {
  return (Object.keys(labels) as Member[]).map((member): `${Family}:${Member}` => `${family}:${member}`);
}

/** The figures about students, which a district that runs no schools cannot have. */
const STUDENT_METRICS: MetricId[] = [
  'studentCount',
  'studentShareOfResidents',
  'schoolSpendingPerStudent',
  'stateCostPerPupil',
  'schoolCountedPerStudent',
  'schoolOtherPerStudent',
];

/**
 * Why a town has no value for a metric, in a few words that can follow the town's name and a colon. Usually it
 * is not collected, but some towns have no such figure: one whose district runs no schools, or whose homes are
 * not taxed one by one.
 */
export function absenceOf(id: MetricId, town: TownFacts): string {
  const isAboutStudents =
    STUDENT_METRICS.includes(id) || splitId(id)[0] === 'schoolCategory' || id.startsWith('cost:schools:student:');
  if (isAboutStudents && town.schools && town.schools.lastGrade === null) {
    return 'no schools of its own';
  }

  if ((id === 'averageHomeBill' || id === 'averageSalePrice') && town.typicalHome.note !== null) {
    return 'no homes taxed on their own';
  }

  return 'not collected';
}

/** A town's value for a numeric metric, or null if its data is not collected. */
export function readMetric(id: NumberMetricId, town: TownFacts): MetricReading | null {
  return metricFor(id).read(town);
}
