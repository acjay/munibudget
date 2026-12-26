/**
 * The reader for a town's file from the data repository's `data/munibudget/` folder: the town's figures,
 * each section with its own year, and its budget line by line.
 *
 * `townFactsFromCollected` checks such a file against the schema below, which names only the fields
 * the site uses, and turns it into the site's `TownFacts`. It throws a Zod error naming the field when
 * the file does not match, and an `Error` when the town lacks a figure the site cannot do without, such
 * as the levy for the year of its average tax bill.
 *
 * A town's budget, debt, school district and condominiums can be missing, because they come from documents
 * that could not be collected for every town. The rest comes from statewide tables, so it is required.
 *
 * ## Sources
 *
 * Each figure cites the source records of the documents it came from (see `src/data/sources.ts`). Where
 * the file names a document, such as a town's budget, the data repository's list of paths gives its
 * source. The state and Census tables follow a fixed pattern, so those ids are written out here.
 */

import { z } from 'zod';

import type {
  AppropriationCategory,
  BudgetCategoryTotal,
  CensusEstimate,
  CensusIncome,
  Condominiums,
  Location,
  MunicipalBudget,
  RevenueCategory,
  SourcedFigure,
  SpecialDistrictKind,
  TownFacts,
} from './townFacts.ts';
import { readDemographics } from './demographics.ts';
import type { SourceId } from './sources.ts';
import { schoolBudgetFrom, schoolDistrictSchema } from './schoolBudget.ts';

/** The number of percentage points in a whole, to turn percentages into fractions. */
const PERCENT = 100;

/** How many of a category's lines the site keeps, to name in its tooltip. */
const LARGEST_LINES_KEPT = 3;

/** The year the site shows a budget for when it can, and the years to fall back on, in order. */
const BUDGET_YEARS_BY_PREFERENCE = ['2025', '2026', '2024'];

/** The kinds of municipality in New Jersey, as they end a town's name. */
const MUNICIPALITY_KINDS = ['Borough', 'Township', 'City', 'Town', 'Village'];

/** The Financial Chart of Accounts code of a budget's total revenues. */
const TOTAL_REVENUES_CODE = '13-299';

/** The year of the Census Gazetteer that the data repository's land areas come from. */
const GAZETTEER_YEAR = 2024;

/**
 * The first year whose abstract of ratables comes from the Division of Taxation, one file for each
 * county. Earlier years come from the Division of Local Government Services, one file for the state.
 */
const FIRST_YEAR_OF_COUNTY_ABSTRACTS = 2023;

const valueSchema = z.object({ value: z.number() });
const censusSchema = z.object({ estimate: z.number(), margin_of_error: z.number() });

/** A row of a Census table. A median above the highest that the Census publishes is capped, with no margin of error. */
const censusRowSchema = z.object({
  row: z.string(),
  estimate: z.number().nullable(),
  margin_of_error: z.number().nullable(),
  is_capped: z.boolean().optional(),
});

const budgetLineSchema = z.object({
  category: z.string(),
  label_in_source: z.string().nullable(),
  amount: z.number(),
});

/** One year of a budget side, as the file writes it: its lines, and the totals the budget prints. */
const budgetYearSchema = z.object({
  year: z.number().int(),
  source: z.string().optional(),
  lines: z.array(budgetLineSchema).nullable().optional(),
  printed_totals: z.record(z.string(), z.number()).optional(),
});

/** One side of a budget: the collected year, and the other years under `other_years`. */
const budgetSideSchema = budgetYearSchema.extend({
  other_years: z.record(z.string(), budgetYearSchema).optional(),
});

const levyFiguresSchema = z.object({
  net_taxable_value: valueSchema,
  general_tax_rate_per_100: valueSchema,
  county_general: valueSchema,
  county_library: valueSchema,
  county_health_service: valueSchema,
  county_open_space: valueSchema,
  school_district: valueSchema,
  school_regional_consolidated_joint: valueSchema,
  school_local: valueSchema,
  municipal_purpose: valueSchema,
  municipal_open_space: valueSchema,
  municipal_library: valueSchema,
  total_levy: valueSchema,
});

const municipalitySchema = z.object({
  prepared: z.string(),
  town: z.object({ name: z.string(), dlgs_code: z.string(), county: z.string() }),
  site_opening: z.object({
    population: z.object({ value: z.number().positive(), margin_of_error: z.number(), year: z.string() }),
  }),
  property_base: z.object({
    equalized_value_per_resident: z.array(z.object({ year: z.number().int(), value: z.number() })),
    share_of_taxable_value_pct: z.object({
      year: z.number().int(),
      residential_class_2: z.number(),
      commercial_industrial_4A_4B: z.number(),
      apartments_4C: z.number(),
      vacant_class_1: z.number(),
      farm_3A_3B: z.number(),
    }),
  }),
  taxes_for_a_typical_home: z.object({
    year: z.number().int(),
    average_residential_tax_bill: valueSchema,
    average_assessment: valueSchema.optional(),
    average_sales_price: valueSchema.optional(),
    effective_rate_pct_of_true_value: valueSchema,
  }),
  debt: z
    .object({
      year: z.number().int(),
      net_debt: valueSchema,
      net_debt_pct_of_basis: valueSchema,
    })
    .nullable()
    .optional(),

  // Each statement's name ends with its year, e.g. "metuchen_2024".
  debt_detail: z
    .object({ annual_debt_statements: z.record(z.string(), z.object({ source_file: z.string() })) })
    .nullable()
    .optional(),
  levy_split: z.object({
    year: z.number().int(),
    figures: levyFiguresSchema,
    special_and_fire_districts: z.array(z.object({ name: z.string(), levy: z.number() })).optional(),
    other_years: z.record(z.string(), z.object({ figures: levyFiguresSchema })).optional(),
  }),
  budget_revenues: budgetSideSchema,
  budget_appropriations: budgetSideSchema,
  school_district: schoolDistrictSchema.nullable().optional(),
  census_acs: z.object({
    year: z.string(),
    tables: z
      .object({ B26001: z.object({ rows: z.array(censusSchema).min(1) }) })
      .catchall(z.object({ rows: z.array(censusRowSchema) })),
    site_grouping: z.object({
      B25033_population_by_tenure: z.object({
        all_tenures: z.object({
          homes_1_to_4_units: censusSchema,
          apartments_5_or_more_units: censusSchema,
          mobile_home_boat_rv_other: censusSchema,
        }),
      }),
    }),
  }),
  population_history: z
    .array(
      z.object({
        year: z.number().int(),
        population: z.number(),
        kind: z.enum(['census', 'estimate']),
        note: z.string().nullable().optional(),
        sources: z.array(z.object({ id: z.string() })).min(1),
      }),
    )
    .optional(),
  condominiums: z
    .object({
      year: z.number().int(),
      units_in_master_lots_with_5plus_condo_units: z.number(),
      value_in_master_lots_with_5plus_condo_units: z.number(),
      class2_net_value_all: z.number().positive(),
    })
    .nullable()
    .optional(),
  missing_from_this_draft: z.array(z.union([z.string(), z.object({ item: z.string() })])),
});

/** What a town's figures need from outside its own file. */
export type CollectedContext = {
  /** Each municipality's land area in square miles, by its state code. */
  landAreaByCode: Map<string, number>;

  /** A point inside each municipality, by its state code, for those that the data repository has one for. */
  locationByCode: Map<string, Location>;

  /** The source of each file path that the towns' files cite. */
  sourceByPath: Map<string, SourceId>;

  /** The state codes of towns that need their kind in their name, to tell them from another in their county. */
  namesakeCodes: Set<string>;
};

type Municipality = z.infer<typeof municipalitySchema>;
type BudgetYear = z.infer<typeof budgetYearSchema>;
type BudgetSide = z.infer<typeof budgetSideSchema>;
type LevyFigures = z.infer<typeof levyFiguresSchema>;

/** The categories each side of a budget may use; a line in any other category is an error in the file. */
const REVENUE_CATEGORIES = new Set<string>([
  'propertyTax',
  'surplus',
  'localRevenues',
  'stateAid',
  'grants',
  'pilots',
  'otherRevenue',
]);

const APPROPRIATION_CATEGORIES = new Set<string>([
  'police',
  'fireAndEms',
  'publicWorks',
  'parksAndRecreation',
  'generalGovernment',
  'library',
  'insurance',
  'pensions',
  'utilities',
  'debtService',
  'capital',
  'uncollectedTaxReserve',
  'grantFundedPrograms',
  'other',
]);

/** A town's name split into its place and its kind, e.g. "Metuchen Borough" into "Metuchen" and "borough". */
export function splitName(name: string): { place: string; kind: string } {
  const kind = MUNICIPALITY_KINDS.find((candidate) => name.endsWith(` ${candidate}`));
  if (!kind) {
    return { place: name, kind: 'municipality' };
  }

  return { place: name.slice(0, -kind.length - 1), kind: kind.toLowerCase() };
}

/** A budget side's year, from the collected year or `other_years`, if it has lines. */
function budgetYearOf(side: BudgetSide, year: string): BudgetYear | null {
  const candidate = String(side.year) === year ? side : side.other_years?.[year];
  if (!candidate?.lines || candidate.lines.length === 0) {
    return null;
  }

  return candidate;
}

/** A budget side's lines summed by category, largest first, each with its largest lines named. */
function categoryTotals<Category extends string>(
  budgetYear: BudgetYear,
  allowedCategories: Set<string>,
  townName: string,
): BudgetCategoryTotal<Category>[] {
  const linesByCategory = new Map<string, { label: string | null; amount: number }[]>();
  for (const line of budgetYear.lines ?? []) {
    if (!allowedCategories.has(line.category)) {
      throw new Error(
        `${townName} ${budgetYear.year}: budget line category "${line.category}" is not one the site knows.`,
      );
    }

    const lines = linesByCategory.get(line.category) ?? [];
    lines.push({ label: line.label_in_source, amount: line.amount });
    linesByCategory.set(line.category, lines);
  }

  return [...linesByCategory.entries()]
    .map(([category, lines]) => ({
      category: category as Category,
      amount: lines.reduce((total, line) => total + line.amount, 0),
      largestLines: lines
        .filter((line): line is { label: string; amount: number } => line.label !== null && line.amount > 0)
        .sort((first, second) => second.amount - first.amount)
        .slice(0, LARGEST_LINES_KEPT),
    }))
    .sort((first, second) => second.amount - first.amount);
}

/** The town's budget for the preferred year, or the nearest year with lines on both sides; null if none. */
function budgetOf(municipality: Municipality, context: CollectedContext): MunicipalBudget | null {
  for (const year of BUDGET_YEARS_BY_PREFERENCE) {
    const revenues = budgetYearOf(municipality.budget_revenues, year);
    const appropriations = budgetYearOf(municipality.budget_appropriations, year);
    if (!revenues || !appropriations) {
      continue;
    }

    const revenueTotals = categoryTotals<RevenueCategory>(revenues, REVENUE_CATEGORIES, municipality.town.name);
    const total =
      revenues.printed_totals?.[TOTAL_REVENUES_CODE] ?? revenueTotals.reduce((sum, line) => sum + line.amount, 0);

    return {
      year: revenues.year,
      sources: [sourceOfPath(revenues.source ?? municipality.budget_revenues.source, context, municipality.town.name)],
      total,
      revenues: revenueTotals,
      appropriations: categoryTotals<AppropriationCategory>(
        appropriations,
        APPROPRIATION_CATEGORIES,
        municipality.town.name,
      ),
    };
  }

  return null;
}

/** The source a file path stands for. Throws if the path is missing, or the data repository does not list it. */
function sourceOfPath(path: string | undefined, context: CollectedContext, townName: string): SourceId {
  const source = path === undefined ? undefined : context.sourceByPath.get(path);
  if (source === undefined) {
    throw new Error(`${townName} cites ${path ?? 'no file'}, which is not in the data repository's list of sources.`);
  }

  return source;
}

/** The state's abstract of ratables for a year: every town's taxable value and levies. */
function abstractOfRatables(year: number, county: string): SourceId {
  return year < FIRST_YEAR_OF_COUNTY_ABSTRACTS
    ? `nj-dlgs/property-tax-abstract/${year}/statewide`
    : `nj-taxation/abstract-of-ratables/${year}/${county.toLowerCase().replaceAll(' ', '-')}`;
}

/** The state's list of every taxed property for a year, which it calls MOD-IV. */
function taxList(year: number): SourceId {
  return `nj-taxation/mod-iv/${year}/statewide`;
}

/** A Census table, from the period its figures cover, written as "ACS 5-year 2020-2024". */
function censusTable(table: string, period: string): SourceId {
  return `census/acs-5-year/${period.slice(-4)}/${table}`;
}

/** The levy figures for a tax year, from the collected year or `other_years`. Throws if there are none. */
function levyFiguresFor(municipality: Municipality, year: number): LevyFigures {
  const levy = municipality.levy_split;
  const figures = levy.year === year ? levy.figures : levy.other_years?.[String(year)]?.figures;
  if (!figures) {
    throw new Error(`${municipality.town.name} has no levy figures for ${year}.`);
  }

  return figures;
}

/** A Census estimate in the site's names. */
function toEstimate(row: { estimate: number; margin_of_error: number }): CensusEstimate {
  return { estimate: row.estimate, marginOfError: row.margin_of_error };
}

/** The words in a special district's name, in lower case, that tell its kind. */
const DISTRICT_KIND_WORDS: [string, SpecialDistrictKind][] = [
  ['fire', 'fire'],
  ['garbage', 'garbage'],
  ['improv', 'improvement'],
  ['special imp', 'improvement'],
];

/**
 * The towns whose special district the state's abstract of ratables names only by the town, e.g. "SUMMIT,
 * CITY". Each is an improvement district: the state's list of those has exactly one in each of these towns.
 * See the New Jersey 2010 Improvement District Census, https://www.nj.gov/dca/dlps/pdf/id_census.pdf.
 */
const TOWNS_WITH_UNNAMED_IMPROVEMENT_DISTRICT = new Set([
  'Cranford Township',
  'New Providence Borough',
  'Summit City',
  'Westfield Town',
]);

/** Whether a district's name is only its town's, as in "CRANFORD, TWP". */
function isNamedForTown(districtName: string, townName: string): boolean {
  return districtName.split(',')[0].toLowerCase() === splitName(townName).place.toLowerCase();
}

/** The kind of a special district, from its name and its town's. Throws if they do not tell. */
function districtKindOf(name: string, townName: string): SpecialDistrictKind {
  if (TOWNS_WITH_UNNAMED_IMPROVEMENT_DISTRICT.has(townName) && isNamedForTown(name, townName)) {
    return 'improvement';
  }

  const match = DISTRICT_KIND_WORDS.find(([word]) => name.toLowerCase().includes(word));
  if (!match) {
    throw new Error(`The kind of the special district "${name}" is not one the site knows.`);
  }

  return match[1];
}

/** A town's land area, matched by its state code. Throws if the table does not have the town. */
function landAreaOf(municipality: Municipality, context: CollectedContext): TownFacts['landArea'] {
  const value = context.landAreaByCode.get(municipality.town.dlgs_code);
  if (value === undefined) {
    throw new Error(`${municipality.town.name} has no land area.`);
  }

  return { value, year: GAZETTEER_YEAR, sources: [`census/gazetteer/${GAZETTEER_YEAR}/nj-county-subdivisions`] };
}

/** The source of a town's annual debt statement for a year. Throws if the file does not name the statement. */
function debtStatementSource(municipality: Municipality, year: number, context: CollectedContext): SourceId {
  const statements = Object.entries(municipality.debt_detail?.annual_debt_statements ?? {});
  const statement = statements.find(([name]) => name.endsWith(`_${year}`));

  return sourceOfPath(statement?.[1].source_file, context, municipality.town.name);
}

/** A town's condominium units in large complexes, or null if they are not collected. */
function condominiumsOf(municipality: Municipality): Condominiums | null {
  const condominiums = municipality.condominiums;
  if (!condominiums) {
    return null;
  }

  return {
    year: condominiums.year,
    sources: [taxList(condominiums.year)],
    unitsInLargeComplexes: condominiums.units_in_master_lots_with_5plus_condo_units,
    shareOfHomesValueInLargeComplexes:
      condominiums.value_in_master_lots_with_5plus_condo_units / condominiums.class2_net_value_all,
  };
}

/** The highest income that the Census publishes a median for, in dollars. It prints one dollar more for any above it. */
const HIGHEST_MEDIAN_INCOME = 250_000;

/** The first row of a Census table of incomes, or null if the town's file does not have it. */
function incomeOf(municipality: Municipality, table: 'B19013' | 'B19113' | 'B19301'): CensusIncome | null {
  const census = municipality.census_acs;
  const row = census.tables[table]?.rows[0];
  if (!row || row.estimate === null) {
    return null;
  }

  return {
    value: row.is_capped ? HIGHEST_MEDIAN_INCOME : row.estimate,
    isCapped: row.is_capped ?? false,
    marginOfError: row.margin_of_error,
    years: census.year,
    sources: [censusTable(table.toLowerCase(), census.year)],
  };
}

/** One town's entry, in the site's names and units. */
function toTownFacts(municipality: Municipality, context: CollectedContext): TownFacts {
  const { place: shortPlace, kind } = splitName(municipality.town.name);
  const place = context.namesakeCodes.has(municipality.town.dlgs_code) ? municipality.town.name : shortPlace;
  const population = municipality.site_opening.population;
  const levy = municipality.levy_split;
  const figures = levy.figures;
  const shares = municipality.property_base.share_of_taxable_value_pct;
  const home = municipality.taxes_for_a_typical_home;
  const housing = municipality.census_acs.site_grouping.B25033_population_by_tenure.all_tenures;
  const debt = municipality.debt;

  // The one table that the site always needs has a stricter shape, which does not name its rows.
  const { B26001: _groupQuarters, ...surveyTables } = municipality.census_acs.tables;

  /** A figure whose year is the typical-home section's, from one of the Division of Taxation's yearly reports. */
  function ofHomeYear(figure: { value: number }, series: string, divisor = 1): SourcedFigure {
    return {
      value: figure.value / divisor,
      year: home.year,
      sources: [`nj-taxation/${series}/${home.year}/statewide`],
    };
  }

  return {
    key: place.toLowerCase().replaceAll(' ', '-'),
    stateCode: municipality.town.dlgs_code,
    place,
    kind,
    county: municipality.town.county,
    prepared: municipality.prepared,
    population: {
      value: population.value,
      marginOfError: population.margin_of_error,
      years: population.year,
      sources: [censusTable('b01003', population.year)],
    },
    location: context.locationByCode.get(municipality.town.dlgs_code) ?? null,
    landArea: landAreaOf(municipality, context),
    budget: budgetOf(municipality, context),
    schools: municipality.school_district
      ? schoolBudgetFrom(municipality.school_district, municipality.town.name, (path) =>
          sourceOfPath(path, context, municipality.town.name),
        )
      : null,
    levy: {
      year: levy.year,
      sources: [abstractOfRatables(levy.year, municipality.town.county)],
      schools:
        figures.school_district.value + figures.school_regional_consolidated_joint.value + figures.school_local.value,
      county:
        figures.county_general.value +
        figures.county_library.value +
        figures.county_health_service.value +
        figures.county_open_space.value,
      town: figures.municipal_purpose.value + figures.municipal_open_space.value,
      library: figures.municipal_library.value,
      total: figures.total_levy.value,
      netTaxableValue: figures.net_taxable_value.value,
      ratePer100: figures.general_tax_rate_per_100.value,
      districts: (levy.special_and_fire_districts ?? []).map((district) => ({
        name: district.name,
        kind: districtKindOf(district.name, municipality.town.name),
        levy: district.levy,
      })),
    },
    taxBaseShares: {
      year: shares.year,
      sources: [taxList(shares.year)],
      homes: shares.residential_class_2 / PERCENT,
      apartments: shares.apartments_4C / PERCENT,
      businesses: shares.commercial_industrial_4A_4B / PERCENT,
      vacantLand: shares.vacant_class_1 / PERCENT,
      farms: shares.farm_3A_3B / PERCENT,
    },
    residents: {
      years: municipality.census_acs.year,
      sources: ['b25033', 'b26001'].map((table) => censusTable(table, municipality.census_acs.year)),
      inHomes: toEstimate(housing.homes_1_to_4_units),
      inApartments: toEstimate(housing.apartments_5_or_more_units),
      inOtherHousing: toEstimate(housing.mobile_home_boat_rv_other),
      inGroupQuarters: toEstimate(municipality.census_acs.tables.B26001.rows[0]),
    },
    income: {
      household: incomeOf(municipality, 'B19013'),
      family: incomeOf(municipality, 'B19113'),
      perCapita: incomeOf(municipality, 'B19301'),
    },
    demographics: readDemographics(
      {
        years: municipality.census_acs.year,
        tables: surveyTables,
        sourceOf: (table) => censusTable(table.toLowerCase(), municipality.census_acs.year),
      },
      (municipality.population_history ?? []).map((count) => ({
        year: count.year,
        population: count.population,
        kind: count.kind,
        note: count.note ?? null,
        sources: count.sources.map((source) => source.id),
      })),
    ),
    condominiums: condominiumsOf(municipality),
    typicalHome: {
      year: home.year,
      averageBill: ofHomeYear(home.average_residential_tax_bill, 'average-residential-tax'),
      averageAssessment: home.average_assessment
        ? ofHomeYear(home.average_assessment, 'average-residential-statistics')
        : null,
      averageSalePrice: home.average_sales_price
        ? ofHomeYear(home.average_sales_price, 'average-residential-statistics')
        : null,
      effectiveRate: ofHomeYear(home.effective_rate_pct_of_true_value, 'general-tax-rates', PERCENT),
      shareOfLevy: home.average_residential_tax_bill.value / levyFiguresFor(municipality, home.year).total_levy.value,
    },
    equalizedValuePerResident: municipality.property_base.equalized_value_per_resident
      .map(({ year, value }) => ({ year, value, sources: [abstractOfRatables(year, municipality.town.county)] }))
      .sort((first, second) => first.year - second.year),
    debt: debt
      ? {
          year: debt.year,
          sources: [debtStatementSource(municipality, debt.year, context)],
          netDebt: debt.net_debt.value,
          shareOfEqualizedValue: debt.net_debt_pct_of_basis.value / PERCENT,
        }
      : null,
    notCollected: municipality.missing_from_this_draft.map((gap) => (typeof gap === 'string' ? gap : gap.item)),
  };
}

/**
 * Reads a town's file and returns the town's facts. Takes the file's parsed JSON, and what the figures
 * need from outside it. Throws a Zod error naming each field that is missing or of the wrong type, or an
 * `Error` for a town that lacks a figure or a source the site needs.
 */
export function townFactsFromCollected(json: unknown, context: CollectedContext): TownFacts {
  return toTownFacts(municipalitySchema.parse(json), context);
}
