/**
 * The reader for a town's file from the data repository's `data/munibudget/` folder: the town's figures,
 * each section with its own year, and its budget line by line.
 *
 * `townFromCollected` checks such a file against the schema below, which names only the fields
 * the site uses, and turns it into the site's `TownFacts` and `TownBudgetLines`. It throws a Zod error naming the field when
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

import {
  DATA_NOTE_IMPORTANCES,
  DATA_NOTE_TOPICS,
  type AppropriationCategory,
  type BudgetCategoryTotal,
  type CensusEstimate,
  type CensusIncome,
  type Condominiums,
  type CountyTax,
  type Location,
  type MunicipalBudget,
  type RevenueCategory,
  type SourcedFigure,
  type SpecialDistrictKind,
  type TownFacts,
} from './townFacts.ts';
import {
  DOLLAR_TOLERANCE,
  linesAddingUpTo,
  type BudgetLine,
  type MunicipalBudgetLines,
  type TownBudgetLines,
} from './budgetLines.ts';
import { readDemographics } from './demographics.ts';
import type { SourceId } from './sources.ts';
import { schoolBudgetFrom, schoolDistrictSchema, type SchoolsRead } from './schoolBudget.ts';
import type { ReportUnknown } from './unknownItems.ts';

/** The number of percentage points in a whole, to turn percentages into fractions. */
const PERCENT = 100;

/** How many of a category's lines the site keeps, to name in its tooltip. */
const LARGEST_LINES_KEPT = 3;

/** The year the site shows a budget for when it can, and the years to fall back on, in order. */
const BUDGET_YEARS_BY_PREFERENCE = ['2025', '2026', '2024'];

/** The kinds of municipality in New Jersey, as they end a town's name. */
const MUNICIPALITY_KINDS = ['Borough', 'Township', 'City', 'Town', 'Village'];

/** The cities whose place's name ends with "City", which must stay when the kind is taken off. */
const PLACES_NAMED_CITY = new Set([
  'Atlantic City',
  'Corbin City',
  'Egg Harbor City',
  'Gloucester City',
  'Jersey City',
  'Ocean City',
  'Sea Isle City',
  'Union City',
]);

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
const nullableValueSchema = z.object({ value: z.number().nullable() });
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

  // Whether the budget is as the town adopted it, or as it was introduced, with a note that says why.
  stage: z.enum(['adopted', 'introduced']).nullable().optional(),
  stage_note: z.string().nullable().optional(),
  lines: z.array(budgetLineSchema).nullable().optional(),
  printed_totals: z.record(z.string(), z.number()).optional(),
});

/** One side of a budget: the collected year, and the other years under `other_years`. */
const budgetSideSchema = budgetYearSchema.extend({
  other_years: z.record(z.string(), budgetYearSchema).optional(),
});

const levyFiguresSchema = z.object({
  net_taxable_value: valueSchema,
  equalized_value_net_valuation_for_county: valueSchema,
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

  // Only for the few towns that have it: aid that pays part of `county_general`, and is not in `total_levy`.
  state_aid_for_county_general: valueSchema.optional(),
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

    // Null in a town where no home is taxed on its own, whose `note` says so.
    average_residential_tax_bill: nullableValueSchema,
    average_assessment: nullableValueSchema.optional(),
    average_sales_price: nullableValueSchema.optional(),
    note: z.string().optional(),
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

  // The district for older students, for a town whose own district teaches only the younger ones.
  regional_school_district: schoolDistrictSchema.nullable().optional(),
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

  // A new topic or importance does not leave the town out: the note is still shown. Files from before there were
  // notes have none.
  data_notes: z
    .array(
      z.object({
        topic: z.enum(DATA_NOTE_TOPICS).catch('other'),
        importance: z.enum(DATA_NOTE_IMPORTANCES).catch('minor'),
        text: z.string(),
      }),
    )
    .default([]),
});

/** What a town's figures need from outside its own file. */
export type CollectedContext = {
  /** Each municipality's land area in square miles, by its state code. */
  landAreaByCode: Map<string, number>;

  /** A point inside each municipality, by its state code, for those that the data repository has one for. */
  locationByCode: Map<string, Location>;

  /** The source of each file path that the towns' files cite. */
  sourceByPath: Map<string, SourceId>;

  /** What the site calls each town, by its state code, where that is not just its place's name. */
  placeByCode: Map<string, string>;

  /** Told of each thing in the file that the site's code does not know, and so counts as "other". */
  reportUnknown: ReportUnknown;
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
  if (PLACES_NAMED_CITY.has(name)) {
    return { place: name, kind: 'city' };
  }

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

/** A line of a budget. Its label is null if the document's text did not give one. */
type ReadLine = { label: string | null; amount: number };

/** What to call a line whose label is missing. */
const MISSING_LABEL = 'A line whose label could not be read';

/** A budget side's lines by category. Throws if one is in a category that the site does not know. */
function linesByCategoryOf<Category extends string>(
  budgetYear: BudgetYear,
  allowedCategories: Set<string>,
  townName: string,
): Map<Category, ReadLine[]> {
  const linesByCategory = new Map<Category, ReadLine[]>();
  for (const line of budgetYear.lines ?? []) {
    if (!allowedCategories.has(line.category)) {
      throw new Error(
        `${townName} ${budgetYear.year}: budget line category "${line.category}" is not one the site knows.`,
      );
    }

    const category = line.category as Category;
    const lines = linesByCategory.get(category) ?? [];
    lines.push({ label: line.label_in_source, amount: line.amount });
    linesByCategory.set(category, lines);
  }

  return linesByCategory;
}

/** The total of each category's lines, largest first, each with its largest lines named. */
function categoryTotals<Category extends string>(
  linesByCategory: Map<Category, ReadLine[]>,
): BudgetCategoryTotal<Category>[] {
  return [...linesByCategory.entries()]
    .map(([category, lines]) => ({
      category,
      amount: lines.reduce((total, line) => total + line.amount, 0),
      largestLines: lines
        .filter((line): line is { label: string; amount: number } => line.label !== null && line.amount > 0)
        .sort((first, second) => second.amount - first.amount)
        .slice(0, LARGEST_LINES_KEPT),
    }))
    .sort((first, second) => second.amount - first.amount);
}

/** Every line of each category, for the page to list, with one more where they do not add up to the category's total. */
function listedLines<Category extends string>(
  totals: BudgetCategoryTotal<Category>[],
  linesByCategory: Map<Category, ReadLine[]>,
): Partial<Record<Category, BudgetLine[]>> {
  return Object.fromEntries(
    totals.map(({ category, amount }) => [
      category,
      linesAddingUpTo(
        amount,
        (linesByCategory.get(category) ?? []).map((line) => ({ ...line, label: line.label ?? MISSING_LABEL })),
      ),
    ]),
  ) as Partial<Record<Category, BudgetLine[]>>;
}

/** What to call the part of a budget's printed total that none of its revenue lines gives. */
const UNLISTED_REVENUE_LABEL = 'Revenue that the budget counts but does not list';

/**
 * A budget's revenues with any that its printed total counts but its lines leave out, as other revenue. Without
 * it, the revenues would not add up to the spending. Montclair's 2025 budget leaves out five grants.
 */
function withUnlistedRevenue(
  revenues: BudgetCategoryTotal<RevenueCategory>[],
  unlisted: number,
): BudgetCategoryTotal<RevenueCategory>[] {
  if (unlisted <= DOLLAR_TOLERANCE) {
    return revenues;
  }

  const listed = revenues.find((line) => line.category === 'otherRevenue');
  const other: BudgetCategoryTotal<RevenueCategory> = {
    category: 'otherRevenue',
    amount: (listed?.amount ?? 0) + unlisted,
    largestLines: [...(listed?.largestLines ?? []), { label: UNLISTED_REVENUE_LABEL, amount: unlisted }]
      .sort((first, second) => second.amount - first.amount)
      .slice(0, LARGEST_LINES_KEPT),
  };

  return [...revenues.filter((line) => line !== listed), other].sort((first, second) => second.amount - first.amount);
}

/** What to say of an introduced budget whose file has no note about it. */
const DEFAULT_INTRODUCED_NOTE = 'This is the budget as introduced, not as adopted.';

/** The note for a budget if either of its sides is as introduced, or null if both are as adopted. */
function introducedNoteOf(revenues: BudgetYear, appropriations: BudgetYear): string | null {
  const introduced = [revenues, appropriations].find((side) => side.stage === 'introduced');

  return introduced ? (introduced.stage_note ?? DEFAULT_INTRODUCED_NOTE) : null;
}

/** A town's budget, and every line of it. */
type BudgetRead = { budget: MunicipalBudget; lines: MunicipalBudgetLines };

/** The town's budget for the preferred year, or the nearest year with lines on both sides; null if none. */
function budgetOf(municipality: Municipality, context: CollectedContext): BudgetRead | null {
  for (const year of BUDGET_YEARS_BY_PREFERENCE) {
    const revenues = budgetYearOf(municipality.budget_revenues, year);
    const appropriations = budgetYearOf(municipality.budget_appropriations, year);
    if (!revenues || !appropriations) {
      continue;
    }

    const townName = municipality.town.name;
    const revenueLines = linesByCategoryOf<RevenueCategory>(revenues, REVENUE_CATEGORIES, townName);
    const spendingLines = linesByCategoryOf<AppropriationCategory>(appropriations, APPROPRIATION_CATEGORIES, townName);
    const listedRevenues = categoryTotals(revenueLines);
    const listedTotal = listedRevenues.reduce((sum, line) => sum + line.amount, 0);
    const total = revenues.printed_totals?.[TOTAL_REVENUES_CODE] ?? listedTotal;

    const budget: MunicipalBudget = {
      year: revenues.year,
      introducedNote: introducedNoteOf(revenues, appropriations),
      sources: [sourceOfPath(revenues.source ?? municipality.budget_revenues.source, context, townName)],
      total,
      revenues: withUnlistedRevenue(listedRevenues, total - listedTotal),
      appropriations: categoryTotals(spendingLines),
    };

    return {
      budget,
      lines: {
        revenues: listedLines(budget.revenues, revenueLines),
        spending: listedLines(budget.appropriations, spendingLines),
      },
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

/** The county's taxes on a town, without those that it does not pay. */
function countyTaxesOf(figures: LevyFigures): CountyTax[] {
  const taxes: CountyTax[] = [
    { kind: 'general', levy: figures.county_general.value },
    { kind: 'library', levy: figures.county_library.value },
    { kind: 'health', levy: figures.county_health_service.value },
    { kind: 'openSpace', levy: figures.county_open_space.value },
  ];

  return taxes.filter((tax) => tax.levy !== 0);
}

/**
 * The town's equalized value in the last year that has it per resident. Takes the file, and the values per
 * resident, oldest first. Throws if there are none, or the file has no levy figures for that year.
 */
function equalizedValueOf(municipality: Municipality, perResident: SourcedFigure[]): SourcedFigure {
  const latest = perResident.at(-1);
  if (!latest) {
    throw new Error(`${municipality.town.name} has no equalized value.`);
  }

  return { ...latest, value: levyFiguresFor(municipality, latest.year).equalized_value_net_valuation_for_county.value };
}

/** A Census estimate in the site's names. */
function toEstimate(row: { estimate: number; margin_of_error: number }): CensusEstimate {
  return { estimate: row.estimate, marginOfError: row.margin_of_error };
}

/** The words in a special district's name, in lower case, that tell its kind. */
const DISTRICT_KIND_WORDS: [string, SpecialDistrictKind][] = [
  ['fire', 'fire'],
  ['garbage', 'garbage'],
  ['water', 'water'],
  ['improv', 'improvement'],
  ['special imp', 'improvement'],
  ['spec. imp', 'improvement'],
  ['business imp', 'improvement'],
];

/** The state's code for a fire district, when it is all of the district's name, e.g. "F02". */
const FIRE_DISTRICT_CODE = /^F\d+$/;

/** The state's code for any other special district, when it is all of the district's name, e.g. "S01". */
const SPECIAL_DISTRICT_CODE = /^S\d+$/;

/**
 * Improvement districts whose names do not say so, by town: the form that their names take there, e.g. "S01
 * SPECIAL TAX = S01" in Collingswood, and "SO1 - MIDTOWN" in Elizabeth, which is spelled with a letter O.
 */
const IMPROVEMENT_DISTRICT_NAMES = new Map([
  ['Collingswood Borough', /^S\d+ SPECIAL TAX/],
  ['Elizabeth City', /^SO\d+ - /],
]);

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

/** The kind of a special district, from its name and its town's. It is `other`, and reported, if they do not tell. */
function districtKindOf(name: string, townName: string, reportUnknown: ReportUnknown): SpecialDistrictKind {
  const isUnnamedImprovementDistrict =
    TOWNS_WITH_UNNAMED_IMPROVEMENT_DISTRICT.has(townName) && isNamedForTown(name, townName);
  if (isUnnamedImprovementDistrict || IMPROVEMENT_DISTRICT_NAMES.get(townName)?.test(name)) {
    return 'improvement';
  }

  if (FIRE_DISTRICT_CODE.test(name)) {
    return 'fire';
  }

  const match = DISTRICT_KIND_WORDS.find(([word]) => name.toLowerCase().includes(word));
  if (match) {
    return match[1];
  }

  if (!SPECIAL_DISTRICT_CODE.test(name)) {
    reportUnknown({ kind: 'special district', name });
  }

  return 'other';
}

/** A town's name as a key for links, e.g. "washington-township-gloucester". */
function keyOf(place: string): string {
  return place
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replaceAll(/^-|-$/g, '');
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

/** What a town's file gives: its facts, and every line of its budgets. */
export type TownRead = { facts: TownFacts; lines: TownBudgetLines };

/** One town's entry, in the site's names and units. */
function toTown(municipality: Municipality, context: CollectedContext): TownRead {
  const { place: shortPlace, kind } = splitName(municipality.town.name);
  const place = context.placeByCode.get(municipality.town.dlgs_code) ?? shortPlace;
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
  function ofHomeYear(value: number, series: string, divisor = 1): SourcedFigure {
    return {
      value: value / divisor,
      year: home.year,
      sources: [`nj-taxation/${series}/${home.year}/statewide`],
    };
  }

  /** The same for a figure that can be missing. */
  function ofHomeYearIfAny(figure: { value: number | null } | undefined, series: string): SourcedFigure | null {
    return figure === undefined || figure.value === null ? null : ofHomeYear(figure.value, series);
  }

  /** The site's budget for one of the file's school districts, or null if the file does not have it. */
  function schoolsFrom(district: Municipality['school_district']): SchoolsRead | null {
    return district
      ? schoolBudgetFrom(
          district,
          municipality.town.name,
          (path) => sourceOfPath(path, context, municipality.town.name),
          context.reportUnknown,
        )
      : null;
  }

  const equalizedValuePerResident = municipality.property_base.equalized_value_per_resident
    .map(({ year, value }) => ({ year, value, sources: [abstractOfRatables(year, municipality.town.county)] }))
    .sort((first, second) => first.year - second.year);

  const averageBill = ofHomeYearIfAny(home.average_residential_tax_bill, 'average-residential-tax');
  if (averageBill === null && home.note === undefined) {
    throw new Error(`${municipality.town.name} has no average tax bill, and no note that says why.`);
  }

  const countyStateAid = figures.state_aid_for_county_general?.value ?? 0;
  const countyTaxes = countyTaxesOf(figures);
  const budget = budgetOf(municipality, context);
  const schools = schoolsFrom(municipality.school_district);
  const regionalSchools = schoolsFrom(municipality.regional_school_district);

  const facts: TownFacts = {
    key: keyOf(place),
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
    budget: budget?.budget ?? null,
    schools: schools?.budget ?? null,
    regionalSchools: regionalSchools?.budget ?? null,
    levy: {
      year: levy.year,
      sources: [abstractOfRatables(levy.year, municipality.town.county)],
      schools:
        figures.school_district.value + figures.school_regional_consolidated_joint.value + figures.school_local.value,
      county: countyTaxes.reduce((total, tax) => total + tax.levy, 0) - countyStateAid,
      countyTaxes,
      countyStateAid,
      town: figures.municipal_purpose.value + figures.municipal_open_space.value,
      library: figures.municipal_library.value,
      total: figures.total_levy.value,
      netTaxableValue: figures.net_taxable_value.value,
      ratePer100: figures.general_tax_rate_per_100.value,
      districts: (levy.special_and_fire_districts ?? []).map((district) => ({
        name: district.name,
        kind: districtKindOf(district.name, municipality.town.name, context.reportUnknown),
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
      averageBill,
      averageAssessment: ofHomeYearIfAny(home.average_assessment, 'average-residential-statistics'),
      averageSalePrice: ofHomeYearIfAny(home.average_sales_price, 'average-residential-statistics'),
      effectiveRate: ofHomeYear(home.effective_rate_pct_of_true_value.value, 'general-tax-rates', PERCENT),
      shareOfLevy: averageBill && averageBill.value / levyFiguresFor(municipality, home.year).total_levy.value,
      note: averageBill ? null : (home.note ?? null),
    },
    equalizedValuePerResident,
    equalizedValue: equalizedValueOf(municipality, equalizedValuePerResident),
    debt: debt
      ? {
          year: debt.year,
          sources: [debtStatementSource(municipality, debt.year, context)],
          netDebt: debt.net_debt.value,
          shareOfEqualizedValue: debt.net_debt_pct_of_basis.value / PERCENT,
        }
      : null,
    dataNotes: municipality.data_notes,
  };

  return {
    facts,
    lines: {
      town: budget?.lines ?? null,
      schools: schools?.lines ?? null,
      regionalSchools: regionalSchools?.lines ?? null,
    },
  };
}

/**
 * Reads a town's file and returns the town's facts, and the lines of its budgets. Takes the file's parsed JSON, and what the figures
 * need from outside it. Throws a Zod error naming each field that is missing or of the wrong type, or an
 * `Error` for a town that lacks a figure or a source the site needs.
 */
export function townFromCollected(json: unknown, context: CollectedContext): TownRead {
  return toTown(municipalitySchema.parse(json), context);
}
