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
  BODY_NAMES,
  bodyPerResident,
  buildLocalFlow,
  propertyTaxPerResident,
  SOURCE_LABELS,
  sourcePerResident,
  type FlowSource,
  type SpendingBody,
} from '../budget/localFlow.ts';
import { groupByStateCost, LEFT_OUT_OF_STATE_COST, residentialTaxFigures } from '../budget/townFigures.ts';
import type { AppropriationCategory, SchoolSpendingCategory, TownFacts } from '../data/townFacts.ts';

/** The name of a comparable figure. Parameterized ids name one category or source of a family. */
export type MetricId =
  | 'population'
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
  | 'townResidentialShare'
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
  | 'debtShareOfValue';

/**
 * How a metric's values are written: dollars ("$6,566"), large dollar totals ("$61.2M"), a percentage
 * ("62%"), a tax rate ("2.46%"), or a count ("15,144").
 */
export type MetricFormat = 'money' | 'moneyCompact' | 'percent' | 'rate' | 'count';

/** One town's value for a metric, with the year and the sources it comes from. */
export type MetricReading = {
  value: number;
  year: string;
  sources: string[];

  /** A short caveat about this town's value, e.g. that its town budget is missing. */
  caveat?: string;
};

/** A comparable figure: what it is, and how to read it for a town. */
export type Metric = {
  id: MetricId;

  /** A short name, e.g. "Spending per resident". */
  name: string;

  /** What the figure is, in a sentence or two. */
  definition: string;

  /** How the site works it out, if that is not plain from the definition. */
  method?: string;

  format: MetricFormat;

  /** The town's value, or null if the data for it is not collected. */
  read: (town: TownFacts) => MetricReading | null;
};

/** Writes a value in a metric's format. */
export function formatMetric(format: MetricFormat, value: number): string {
  switch (format) {
    case 'money':
      return formatMoney(value);
    case 'moneyCompact':
      return formatMoneyCompact(value);
    case 'count':
      return Math.round(value).toLocaleString('en-US');
    case 'percent':
      return formatPercent(value);
    case 'rate':
      return formatRate(value);
  }
}

// Each town's main diagram, worked out once.
const localFlows = new WeakMap<TownFacts, FlowGraph>();

/** A town's main diagram: the schools', the town's and the county's money per resident. */
function localFlowOf(town: TownFacts): FlowGraph {
  const cached = localFlows.get(town);
  if (cached) {
    return cached;
  }

  const graph = buildLocalFlow(town);
  localFlows.set(town, graph);

  return graph;
}

/** The year and sources of a town's main diagram, which combines its three budgets. */
function localFlowProvenance(town: TownFacts): Pick<MetricReading, 'year' | 'sources' | 'caveat'> {
  const townYear = town.budget ? String(town.budget.year) : String(town.levy.year);

  return {
    year: `${town.schools.schoolYear} schools, ${townYear} town, ${town.levy.year} county`,
    sources: [
      ...new Set([
        town.schools.source,
        town.budget ? town.budget.source : town.levy.source,
        town.levy.source,
        town.taxBaseShares.source,
        town.population.source,
      ]),
    ],
    caveat: town.budget ? undefined : 'Its town budget is not collected, so its town counts property tax only.',
  };
}

/** A reading of the main diagram, with its provenance. */
function fromLocalFlow(town: TownFacts, value: number): MetricReading {
  return { value, ...localFlowProvenance(town) };
}

/** The sum of some lines' amounts. */
function sumOf(lines: { amount: number }[]): number {
  return lines.reduce((sum, line) => sum + line.amount, 0);
}

/** A reading of a school district's budget per student; null if its enrollment is not collected. */
function perStudent(town: TownFacts, amount: number): MetricReading | null {
  const students = town.schools.enrolled;
  if (!students) {
    return null;
  }

  return {
    value: amount / students,
    year: `${town.schools.schoolYear} school year`,
    sources: [town.schools.source],
  };
}

/**
 * A note for the totals: a total grows with a town's size, so it compares towns' scale rather than
 * what they spend on each resident.
 */
const TOTAL_METHOD =
  'A total grows with the town’s size. To compare what towns spend on each resident, tap a figure per resident instead.';

/** The fixed metrics, by id. */
const FIXED_METRICS: Metric[] = [
  {
    id: 'population',
    name: 'Population',
    definition: 'The number of people who live in the town, as the Census Bureau estimates it.',
    method: 'An estimate from the American Community Survey, averaged over five years, with a margin of error.',
    format: 'count',
    read: (town) => ({
      value: town.population.value,
      year: `Census ${town.population.years}`,
      sources: [town.population.source],
    }),
  },
  {
    id: 'schoolBudgetTotal',
    name: 'School district budget',
    definition:
      'The school district’s whole budget for the school year: all its funds (operating, grants and debt), with money moved between them counted once.',
    method: TOTAL_METHOD,
    format: 'moneyCompact',
    read: (town) => ({
      value: town.schools.total,
      year: `${town.schools.schoolYear} school year`,
      sources: [town.schools.source],
    }),
  },
  {
    id: 'townBudgetTotal',
    name: 'Town budget',
    definition: 'The town’s own adopted budget for the year, including its library.',
    method: TOTAL_METHOD,
    format: 'moneyCompact',
    read: (town) =>
      town.budget ? { value: town.budget.total, year: String(town.budget.year), sources: [town.budget.source] } : null,
  },
  {
    id: 'countyLevyTotal',
    name: 'Share of county property tax',
    definition:
      'The property tax the town’s owners pay to the county in a year. Each town pays a share of the county’s levy by its property value.',
    method: TOTAL_METHOD,
    format: 'moneyCompact',
    read: (town) => ({ value: town.levy.county, year: String(town.levy.year), sources: [town.levy.source] }),
  },
  {
    id: 'studentCount',
    name: 'Students',
    definition: 'The school district’s students on roll in the school year, as the district estimated in its budget.',
    format: 'count',
    read: (town) =>
      town.schools.enrolled
        ? {
            value: town.schools.enrolled,
            year: `${town.schools.schoolYear} school year`,
            sources: [town.schools.source],
          }
        : null,
  },
  {
    id: 'residentialTaxTotal',
    name: 'Property tax on housing',
    definition:
      'All the property tax paid on houses, condominiums and apartment buildings in a year, for the schools, the town and the county.',
    method: TOTAL_METHOD,
    format: 'moneyCompact',
    read: (town) => ({
      value: residentialTaxFigures(town).residentialTax,
      year: `${town.levy.year} levy, ${town.taxBaseShares.year} tax list`,
      sources: [town.levy.source, town.taxBaseShares.source],
    }),
  },
  {
    id: 'specialDistrictsTotal',
    name: 'Special district levies',
    definition:
      'Levies that parts of the town pay for special districts, such as a fire district or a business improvement district, on top of the town-wide levy.',
    method: TOTAL_METHOD,
    format: 'moneyCompact',
    read: (town) => ({
      value: town.levy.districts.reduce((total, district) => total + district.levy, 0),
      year: String(town.levy.year),
      sources: [town.levy.source],
    }),
  },
  {
    id: 'condominiumsInLargeComplexes',
    name: 'Condominium units in complexes of five or more',
    definition:
      'Condominium units in complexes of five or more units. They are taxed as homes, but the Census may count their residents as living in apartment buildings.',
    format: 'count',
    read: (town) => ({
      value: town.condominiums.unitsInLargeComplexes,
      year: String(town.taxBaseShares.year),
      sources: [town.condominiums.source],
    }),
  },
  {
    id: 'netDebt',
    name: 'Net debt',
    definition:
      'The town’s debt, less what the law lets it deduct, such as debt for school buildings and self-supporting utilities.',
    method: TOTAL_METHOD,
    format: 'moneyCompact',
    read: (town) =>
      town.debt ? { value: town.debt.netDebt, year: String(town.debt.year), sources: [town.debt.source] } : null,
  },
  {
    id: 'spendingPerResident',
    name: 'Spending per resident',
    definition:
      'What the schools, the town and the county spend on the town in a year, divided by its residents: the school district’s whole budget, the town’s budget with its library, and the town’s share of county property tax.',
    method:
      'School budgets run on a school year, and town and county budgets on a calendar year, so the three come from different years.',
    format: 'money',
    read: (town) => fromLocalFlow(town, localFlowOf(town).totalPerResident),
  },
  {
    id: 'propertyTaxPerResident',
    name: 'Property tax per resident',
    definition:
      'The property tax that pays for the schools’, the town’s and the county’s spending, divided by the town’s residents.',
    format: 'money',
    read: (town) => fromLocalFlow(town, propertyTaxPerResident(localFlowOf(town))),
  },
  {
    id: 'residentialShareOfSpending',
    name: 'Share paid by property tax on homes and apartments',
    definition:
      'The part of the schools’, the town’s and the county’s spending that property tax on houses, condominiums and apartment buildings pays.',
    method:
      'Property tax is split between kinds of property by their shares of taxable value, since one tax rate applies to all of them.',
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
      town.schools.enrolled
        ? {
            value: town.schools.enrolled / town.population.value,
            year: `${town.schools.schoolYear} school year`,
            sources: [town.schools.source, town.population.source],
          }
        : null,
  },
  {
    id: 'schoolSpendingPerStudent',
    name: 'School spending per student, all costs',
    definition:
      'The school district’s whole budget for the year, divided by its students: everything it spends, including debt payments, building projects, buses and grant-funded programs.',
    format: 'money',
    read: (town) => perStudent(town, town.schools.total),
  },
  {
    id: 'stateCostPerPupil',
    name: 'The state’s cost per pupil',
    definition:
      'The New Jersey Department of Education’s budgetary cost per pupil, from its Taxpayers’ Guide to Education Spending. It leaves out costs that depend on when a district built, how far its students travel and how many it places elsewhere, so that districts can be compared.',
    format: 'money',
    read: (town) =>
      town.schools.costPerPupil
        ? {
            value: town.schools.costPerPupil.value,
            year: `${town.schools.schoolYear} school year`,
            sources: [town.schools.costPerPupil.source],
          }
        : null,
  },
  {
    id: 'schoolCountedPerStudent',
    name: 'School costs the state counts, per student',
    definition:
      'The parts of the school district’s budget that the state counts in its cost per pupil, divided by its students: classroom instruction, special education, student support, administration, buildings, benefits and other.',
    method:
      'Worked out from the district’s budget, so it can differ a little from the state’s own figure, which uses the state’s count of students and its own accounts.',
    format: 'money',
    read: (town) => perStudent(town, sumOf(groupByStateCost(town.schools.spending).countedByState)),
  },
  {
    id: 'schoolOtherPerStudent',
    name: 'School costs the state leaves out, per student',
    definition:
      'The parts of the school district’s budget that the state leaves out of its cost per pupil, divided by its students: debt payments, building projects, buses, tuition for students placed elsewhere, and grant-funded programs.',
    format: 'money',
    read: (town) => perStudent(town, sumOf(groupByStateCost(town.schools.spending).leftOutByState)),
  },
  {
    id: 'townResidentialShare',
    name: 'Share of the town’s budget paid by property tax on homes and apartments',
    definition:
      'The part of the town’s own budget, with its library, that property tax on houses, condominiums and apartment buildings pays.',
    format: 'percent',
    read: (town) => {
      if (!town.budget) {
        return null;
      }

      const graph = buildBudgetFlow(town.budget, town.taxBaseShares, town.population.value);

      return {
        value: residentialShareOf(graph, BUDGET_ID),
        year: String(town.budget.year),
        sources: [town.budget.source, town.taxBaseShares.source],
      };
    },
  },
  {
    id: 'housingShareOfTaxBase',
    name: 'Housing’s share of taxable value',
    definition:
      'The share of the town’s taxable property value that is housing: houses, condominiums and apartment buildings. Since one tax rate applies to all property, housing pays this share of all property tax.',
    format: 'percent',
    read: (town) => ({
      value: town.taxBaseShares.homes + town.taxBaseShares.apartments,
      year: String(town.taxBaseShares.year),
      sources: [town.taxBaseShares.source],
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
      sources: [town.taxBaseShares.source],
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
      sources: [town.residents.source],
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
      sources: [town.levy.source],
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
      sources: [town.taxBaseShares.source],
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
      sources: [town.residents.source],
    }),
  },
  {
    id: 'homesTaxPerResident',
    name: 'Property tax on homes, per resident of a home',
    definition:
      'All property tax paid on homes (for the schools, the town and the county), divided by the residents who live in homes.',
    format: 'money',
    read: (town) => ({
      value: residentialTaxFigures(town).homesTaxPerResident,
      year: `${town.levy.year} levy, Census ${town.residents.years}`,
      sources: [town.levy.source, town.taxBaseShares.source, town.residents.source],
    }),
  },
  {
    id: 'apartmentsTaxPerResident',
    name: 'Property tax on apartment buildings, per resident of one',
    definition:
      'All property tax paid on apartment buildings (for the schools, the town and the county), divided by the residents who live in them. Apartment owners pay it, and some of it reaches tenants through rent.',
    format: 'money',
    read: (town) => ({
      value: residentialTaxFigures(town).apartmentsTaxPerResident,
      year: `${town.levy.year} levy, Census ${town.residents.years}`,
      sources: [town.levy.source, town.taxBaseShares.source, town.residents.source],
    }),
  },
  {
    id: 'levyPerResident',
    name: 'Property tax levied per resident',
    definition:
      'All the property tax levied in the town in a year, for the schools, the town, the county and the library, divided by its residents.',
    format: 'money',
    read: (town) => ({
      value: town.levy.total / town.population.value,
      year: String(town.levy.year),
      sources: [town.levy.source, town.population.source],
    }),
  },
  {
    id: 'averageHomeBill',
    name: 'Average tax bill on a home',
    definition: 'The property tax bill on the town’s average home: its average assessment times its tax rate.',
    format: 'money',
    read: (town) => ({
      value: town.typicalHome.averageBill.value,
      year: String(town.typicalHome.averageBill.year),
      sources: [town.typicalHome.averageBill.source],
    }),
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
            sources: [town.typicalHome.averageSalePrice.source],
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
      sources: [town.typicalHome.effectiveRate.source],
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
            sources: ['NJ Division of Taxation, equalized valuations', town.population.source],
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
        ? { value: town.debt.shareOfEqualizedValue, year: String(town.debt.year), sources: [town.debt.source] }
        : null,
  },
];

/** A metric for one source of the main diagram, per resident. */
function flowSourceMetric(source: FlowSource): Metric {
  return {
    id: `flowSource:${source}`,
    name: `${SOURCE_LABELS[source].name}, per resident`,
    definition: SOURCE_LABELS[source].description,
    method: 'Across the schools, the town and the county, divided by the town’s residents.',
    format: 'money',
    read: (town) => fromLocalFlow(town, sourcePerResident(localFlowOf(town), source)),
  };
}

/** What each body's per-resident metric says it covers. */
const BODY_DEFINITIONS: Record<SpendingBody, string> = {
  schools: 'The school district’s whole budget for the school year, divided by the town’s residents.',
  town: 'The town’s own budget for the year, with its library, divided by its residents.',
  county:
    'The town’s share of the county’s property tax, divided by its residents. The county’s other revenue is not counted.',
};

/** The year and sources of one body's figure in a town's main diagram. */
function bodyProvenance(town: TownFacts, body: SpendingBody): Pick<MetricReading, 'year' | 'sources' | 'caveat'> {
  switch (body) {
    case 'schools':
      return { year: `${town.schools.schoolYear} school year`, sources: [town.schools.source, town.population.source] };
    case 'town':
      return town.budget
        ? { year: String(town.budget.year), sources: [town.budget.source, town.population.source] }
        : {
            year: String(town.levy.year),
            sources: [town.levy.source, town.population.source],
            caveat: 'Its town budget is not collected, so this is its town property tax only.',
          };
    case 'county':
      return { year: String(town.levy.year), sources: [town.levy.source, town.population.source] };
  }
}

/** A metric for one body of the main diagram, per resident. */
function bodyMetric(body: SpendingBody): Metric {
  return {
    id: `body:${body}`,
    name: `${BODY_NAMES[body]}, per resident`,
    definition: BODY_DEFINITIONS[body],
    format: 'money',
    read: (town) => ({ value: bodyPerResident(localFlowOf(town), body), ...bodyProvenance(town, body) }),
  };
}

/** A metric for one category of school spending, per student. */
function schoolCategoryMetric(category: SchoolSpendingCategory): Metric {
  const label = SCHOOL_SPENDING_LABELS[category];

  return {
    id: `schoolCategory:${category}`,
    name: `${label.name}, per student`,
    definition: `${label.description} ${
      LEFT_OUT_OF_STATE_COST.has(category)
        ? 'The state leaves this out of its cost per pupil.'
        : 'The state counts this in its cost per pupil.'
    }`,
    format: 'money',
    read: (town) => perStudent(town, sumOf(town.schools.spending.filter((line) => line.category === category))),
  };
}

/** A metric for one category of the town's budget, per resident. */
function townCategoryMetric(category: AppropriationCategory): Metric {
  const label = APPROPRIATION_LABELS[category];

  return {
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
            sources: [town.budget.source, town.population.source],
          }
        : null,
  };
}

/** A metric for one body's share of the property tax levy. */
function levyShareMetric(body: LevyBody): Metric {
  return {
    id: `levyShare:${body}`,
    name: `Share of property tax for ${LEVY_BODY_LABELS[body].name.toLowerCase()}`,
    definition: LEVY_BODY_LABELS[body].description,
    format: 'percent',
    read: (town) => ({
      value: town.levy[body] / town.levy.total,
      year: String(town.levy.year),
      sources: [town.levy.source],
    }),
  };
}

/** The family of a parameterized id, and its parameter, e.g. `schoolCategory` and `instruction`. */
function splitId(id: MetricId): [string, string] {
  const colon = id.indexOf(':');

  return colon < 0 ? [id, ''] : [id.slice(0, colon), id.slice(colon + 1)];
}

/** The metric an id names. Throws for an id that names no metric, which is a mistake in the page's code. */
export function metricFor(id: MetricId): Metric {
  const [family, parameter] = splitId(id);
  switch (family) {
    case 'flowSource':
      return flowSourceMetric(parameter as FlowSource);
    case 'body':
      return bodyMetric(parameter as SpendingBody);
    case 'schoolCategory':
      return schoolCategoryMetric(parameter as SchoolSpendingCategory);
    case 'townCategory':
      return townCategoryMetric(parameter as AppropriationCategory);
    case 'levyShare':
      return levyShareMetric(parameter as LevyBody);
  }

  const metric = FIXED_METRICS.find((candidate) => candidate.id === id);
  if (!metric) {
    throw new Error(`No metric is named ${id}.`);
  }

  return metric;
}

/** A town's value for a metric, or null if its data is not collected. */
export function readMetric(id: MetricId, town: TownFacts): MetricReading | null {
  return metricFor(id).read(town);
}
