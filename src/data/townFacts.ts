/**
 * A town's facts: the figures the site shows for one town, each with the year it describes and the
 * source it came from. `scripts/build-data.ts` makes them from the files the data-collection
 * work produces (see `src/data/collected.ts`), and writes them to `src/data/towns.json`, which the page
 * reads with `parseTowns`.
 *
 * A town's facts can mix years, and can leave out what has not been collected yet: a missing section
 * is `null`. Each figure carries its own year, and the page shows it next to the figure.
 */

import { z } from 'zod';

import { demographicsSchema, type Demographics } from './demographics.ts';
import { sourceIdsSchema, type SourceId } from './sources.ts';

/** A figure from a source: its value, the year it describes, and where it came from. */
export type SourcedFigure = {
  value: number;
  year: number;
  sources: SourceId[];
};

/** A figure that is given for several years, oldest first. */
export type FigureByYear = SourcedFigure[];

/** A Census estimate, with its margin of error at 90% confidence. */
export type CensusEstimate = {
  estimate: number;
  marginOfError: number;
};

/** An income from the Census, in dollars a year. */
export type CensusIncome = {
  value: number;

  /** Whether the income is above `value`, which is then the highest that the Census publishes. */
  isCapped: boolean;

  /** The margin of error at 90% confidence, or null for a capped income, which has none. */
  marginOfError: number | null;

  /** The survey's period, e.g. "2020-2024". */
  years: string;
  sources: SourceId[];
};

/** The incomes of a town's residents. Each is null if it is not collected. */
export type Incomes = {
  /** The median of all households, including people who live alone. */
  household: CensusIncome | null;

  /** The median of families: households of two or more related people. */
  family: CensusIncome | null;

  /** All residents' income, divided by the number of residents. */
  perCapita: CensusIncome | null;
};

/** Where the money in a municipal budget comes from, as the site groups its lines. */
export type RevenueCategory =
  'propertyTax' | 'surplus' | 'localRevenues' | 'stateAid' | 'grants' | 'pilots' | 'otherRevenue';

/** What a municipal budget spends on, as the site groups its lines. */
export type AppropriationCategory =
  | 'police'
  | 'fireAndEms'
  | 'publicWorks'
  | 'parksAndRecreation'
  | 'generalGovernment'
  | 'library'
  | 'insurance'
  | 'pensions'
  | 'utilities'
  | 'debtService'
  | 'capital'
  | 'uncollectedTaxReserve'
  | 'grantFundedPrograms'
  | 'other';

/** The total of one category of a budget, and the largest lines in it, as the budget labels them. */
export type BudgetCategoryTotal<Category extends string> = {
  category: Category;
  amount: number;

  /** The largest lines in the category, largest first, as the budget names them. */
  largestLines: { label: string; amount: number }[];
};

/** A town's own budget: its total, and its revenues and spending by category. */
export type MunicipalBudget = {
  year: number;

  /**
   * A note for a budget that is as the town introduced it, because the adopted one was not available; null for
   * an adopted budget.
   */
  introducedNote: string | null;
  sources: SourceId[];
  total: number;
  revenues: BudgetCategoryTotal<RevenueCategory>[];
  appropriations: BudgetCategoryTotal<AppropriationCategory>[];
};

/**
 * The kinds of special district: a fire district, a garbage district (trash collection), a water district, an
 * improvement district (a business area that pays for its own upkeep and promotion), or `other`, a district
 * whose name does not say what its tax pays for.
 */
export const SPECIAL_DISTRICT_KINDS = ['fire', 'garbage', 'water', 'improvement', 'other'] as const;

export type SpecialDistrictKind = (typeof SPECIAL_DISTRICT_KINDS)[number];

/** A special district's levy: a tax for one service, charged only in the district. */
export type SpecialDistrict = { name: string; kind: SpecialDistrictKind; levy: number };

/** The taxes that a county can levy on a town: its main tax, and those it charges for one purpose. */
export const COUNTY_TAX_KINDS = ['general', 'library', 'health', 'openSpace'] as const;

/** One of the county's taxes on the town, in dollars. */
export type CountyTax = { kind: (typeof COUNTY_TAX_KINDS)[number]; levy: number };

/** What each body levied on the town's property in one tax year, in dollars. */
export type LevySplit = {
  year: number;
  sources: SourceId[];

  /** The school district's levy, local and regional together. */
  schools: number;

  /** The county's levies: general, open space, library and health together, without `countyStateAid`. */
  county: number;

  /** The county's taxes that `county` adds up, before `countyStateAid` is taken off, without those that are zero. */
  countyTaxes: CountyTax[];

  /** State aid that pays part of the town's share of the county's levy, so its owners do not; usually zero. */
  countyStateAid: number;

  /** The town's own levy, with its open space levy. */
  town: number;

  /** The town's library levy. */
  library: number;

  /** All of the above. */
  total: number;

  /** The assessed value the levy is spread over. */
  netTaxableValue: number;

  /** The tax rate, in dollars per $100 of assessed value. */
  ratePer100: number;

  /** The special districts' levies, which are charged on top of `total`. */
  districts: SpecialDistrict[];
};

/** The shares of a town's taxable value held by each class of property, as fractions of 1. */
export type TaxBaseShares = {
  year: number;
  sources: SourceId[];

  /** Houses with one to four families, including condominium units (class 2). */
  homes: number;

  /** Buildings with five or more apartments (class 4C). */
  apartments: number;

  /** Commercial and industrial property together (classes 4A and 4B). */
  businesses: number;

  /** Vacant land (class 1). */
  vacantLand: number;

  /** Farms (classes 3A and 3B). */
  farms: number;
};

/** Where residents live, from the Census: in homes, in apartment buildings, or elsewhere. */
export type Residents = {
  years: string;
  sources: SourceId[];

  /** People in buildings with one to four units, which are taxed as homes (class 2). */
  inHomes: CensusEstimate;

  /** People in buildings with five or more units, most of which are taxed as apartments (class 4C). */
  inApartments: CensusEstimate;

  /** People in mobile homes, boats, RVs and vans. */
  inOtherHousing: CensusEstimate;

  /** People in group quarters, such as dormitories and nursing homes. */
  inGroupQuarters: CensusEstimate;
};

/** The condominium units taxed as homes, and how many of them are in large complexes. */
export type Condominiums = {
  year: number;
  sources: SourceId[];

  /** The number of condominium units in complexes of five or more units: an upper bound for those in large buildings. */
  unitsInLargeComplexes: number;

  /** Those units' share of the assessed value of all homes (class 2), as a fraction. */
  shareOfHomesValueInLargeComplexes: number;
};

/** The average home's tax bill, and the town's tax rates. */
export type TypicalHome = {
  year: number;

  /** Null for a town where no home is taxed on its own; `note` then says so. */
  averageBill: SourcedFigure | null;
  averageAssessment: SourcedFigure | null;
  averageSalePrice: SourcedFigure | null;

  /** The tax rate on market value, as a fraction (0.0246 for 2.46%). */
  effectiveRate: SourcedFigure;

  /**
   * The fraction of a town-wide levy that the average home pays: its bill over the total levy, both this year.
   * Null without an average bill.
   */
  shareOfLevy: number | null;

  /** Why the town has no average bill, or null if it has one. */
  note: string | null;
};

/** The town's net debt, and that debt as a fraction of its equalized value. */
export type Debt = {
  year: number;
  sources: SourceId[];
  netDebt: number;

  /** Net debt over the average equalized value of the last three years, as a fraction. */
  shareOfEqualizedValue: number;
};

/** What a school district's budget is spent on, grouped from the state's account codes. */
export type SchoolSpendingCategory =
  | 'instruction'
  | 'specialEducation'
  | 'tuition'
  | 'studentSupport'
  | 'administration'
  | 'buildings'
  | 'transportation'
  | 'benefits'
  | 'capital'
  | 'debtService'
  | 'grantPrograms'
  | 'schoolBudgets'
  | 'charterSchools'
  | 'other';

/** The last grade of high school. A district that ends earlier sends its older students to another one. */
export const LAST_GRADE_OF_HIGH_SCHOOL = 12;

/**
 * A school district's budget for one school year: all its funds (operating, grants and debt), with
 * money moved between them counted once.
 */
export type SchoolBudget = {
  district: string;

  /** The grades the district teaches, e.g. "PK–12"; null for a district that runs no schools. */
  grades: string | null;

  /**
   * The last grade the district teaches: 12, or 8 for one that sends older students to another district. Null
   * for a district that runs no schools, and pays other districts to teach all its students.
   */
  lastGrade: number | null;

  /**
   * The town's share of the district's levy, as a fraction, for a district that several towns share; null
   * for a district of the town's own. The amounts below are the whole district's either way. It is zero for a
   * town that paid the district nothing that year.
   */
  townShare: { value: number; sources: SourceId[] } | null;

  /** The school year, e.g. "2025–26". */
  schoolYear: string;
  sources: SourceId[];
  total: number;

  /** Where the money comes from. `other` is the rest of the total: grants, fees and debt service aid. */
  revenues: { propertyTax: number; stateAid: number; reserves: number; other: number };
  spending: BudgetCategoryTotal<SchoolSpendingCategory>[];

  /** Students on roll in the school year, as the district estimated in its budget; null if not printed. */
  enrolled: number | null;

  /** The state's budgeted cost per pupil for the school year, which leaves out some costs; null if not found. */
  costPerPupil: { value: number; sources: SourceId[] } | null;
};

/** A point on the map, in degrees. */
export type Location = { latitude: number; longitude: number };

/** The parts of the page that a note on the data can be about; `other` is for a topic that this code does not know. */
export const DATA_NOTE_TOPICS = [
  'budget',
  'property_tax',
  'schools',
  'debt',
  'surplus',
  'condominiums',
  'population',
  'income',
  'other',
] as const;

export type DataNoteTopic = (typeof DATA_NOTE_TOPICS)[number];

/** Whether a note is about a figure that the page leads with (`major`) or a smaller detail (`minor`). */
export const DATA_NOTE_IMPORTANCES = ['major', 'minor'] as const;

/** A note for readers on the state of a town's data: what is missing, older than elsewhere, or odd in the source. */
export type DataNote = {
  topic: DataNoteTopic;
  importance: (typeof DATA_NOTE_IMPORTANCES)[number];

  /** One to three sentences, shown as the data repository wrote them. */
  text: string;
};

/** Everything collected so far about one town. */
export type TownFacts = {
  /** A short, stable key for the town, for links, e.g. "metuchen". */
  key: string;

  /** The state's four-digit code for the town, which finds it in the municipality directory. */
  stateCode: string;

  /** The town's name without its kind, e.g. "Metuchen". */
  place: string;

  /** The kind of municipality, in lower case, e.g. "borough" or "township". */
  kind: string;

  county: string;

  /** The date the collected file was prepared, as written in it (YYYY-MM-DD). */
  prepared: string;

  population: { value: number; marginOfError: number; years: string; sources: SourceId[] };

  /** A point inside the town, to find the towns near it; null if the data repository does not have it. */
  location: Location | null;

  /** The town's land area in square miles, without its water. */
  landArea: SourcedFigure;

  /** The town's budget for the collected year, or the nearest year with one; null if none was readable. */
  budget: MunicipalBudget | null;

  /**
   * The town's school district's budget, for the school year that starts in the collected year; null if it
   * is not collected, or the town has no district of its own.
   */
  schools: SchoolBudget | null;

  /**
   * The budget of the regional district that teaches the town's older students, for a town that pays for two
   * districts; null for any other. `schools` is then the district for its younger students.
   */
  regionalSchools: SchoolBudget | null;

  levy: LevySplit;
  taxBaseShares: TaxBaseShares;
  residents: Residents;
  income: Incomes;
  demographics: Demographics;
  condominiums: Condominiums | null;
  typicalHome: TypicalHome;

  /** The equalized value divided by the population: the town's tax base per resident. */
  equalizedValuePerResident: FigureByYear;

  /** The equalized value itself, in dollars, for the last year of `equalizedValuePerResident`. */
  equalizedValue: SourcedFigure;

  debt: Debt | null;

  /** What a reader should know about the state of the town's data, the most important notes first. */
  dataNotes: DataNote[];
};

const sourcedFigureSchema = z.object({ value: z.number(), year: z.number().int(), sources: sourceIdsSchema });
const figureByYearSchema = z.array(sourcedFigureSchema);
const censusEstimateSchema = z.object({ estimate: z.number(), marginOfError: z.number() });
const censusIncomeSchema = z.object({
  value: z.number(),
  isCapped: z.boolean(),
  marginOfError: z.number().nullable(),
  years: z.string(),
  sources: sourceIdsSchema,
});

export const revenueCategorySchema = z.enum([
  'propertyTax',
  'surplus',
  'localRevenues',
  'stateAid',
  'grants',
  'pilots',
  'otherRevenue',
]);

export const appropriationCategorySchema = z.enum([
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

export const schoolSpendingCategorySchema = z.enum([
  'instruction',
  'specialEducation',
  'tuition',
  'studentSupport',
  'administration',
  'buildings',
  'transportation',
  'benefits',
  'capital',
  'debtService',
  'grantPrograms',
  'schoolBudgets',
  'charterSchools',
  'other',
]);

/** The schema for one category's total, for either side of the budget. */
function categoryTotalSchema<Category extends z.ZodType<string>>(category: Category) {
  return z.object({
    category,
    amount: z.number(),
    largestLines: z.array(z.object({ label: z.string(), amount: z.number() })),
  });
}

const schoolBudgetSchema = z.object({
  district: z.string(),
  grades: z.string().nullable(),
  lastGrade: z.number().int().nullable(),
  townShare: z.object({ value: z.number().min(0).max(1), sources: sourceIdsSchema }).nullable(),
  schoolYear: z.string(),
  sources: sourceIdsSchema,
  total: z.number().positive(),
  revenues: z.object({ propertyTax: z.number(), stateAid: z.number(), reserves: z.number(), other: z.number() }),
  spending: z.array(categoryTotalSchema(schoolSpendingCategorySchema)),
  enrolled: z.number().positive().nullable(),
  costPerPupil: z.object({ value: z.number().positive(), sources: sourceIdsSchema }).nullable(),
});

export const townFactsSchema = z.object({
  key: z.string(),
  stateCode: z.string(),
  place: z.string(),
  kind: z.string(),
  county: z.string(),
  prepared: z.string(),
  population: z.object({
    value: z.number().positive(),
    marginOfError: z.number(),
    years: z.string(),
    sources: sourceIdsSchema,
  }),
  location: z.object({ latitude: z.number(), longitude: z.number() }).nullable(),
  landArea: sourcedFigureSchema.extend({ value: z.number().positive() }),
  budget: z
    .object({
      year: z.number().int(),
      introducedNote: z.string().nullable(),
      sources: sourceIdsSchema,
      total: z.number().positive(),
      revenues: z.array(categoryTotalSchema(revenueCategorySchema)),
      appropriations: z.array(categoryTotalSchema(appropriationCategorySchema)),
    })
    .nullable(),
  schools: schoolBudgetSchema.nullable(),
  regionalSchools: schoolBudgetSchema.nullable(),
  levy: z.object({
    year: z.number().int(),
    sources: sourceIdsSchema,
    schools: z.number(),
    county: z.number(),
    countyTaxes: z.array(z.object({ kind: z.enum(COUNTY_TAX_KINDS), levy: z.number() })),
    countyStateAid: z.number(),
    town: z.number(),
    library: z.number(),
    total: z.number().positive(),
    netTaxableValue: z.number().positive(),
    ratePer100: z.number(),
    districts: z.array(z.object({ name: z.string(), kind: z.enum(SPECIAL_DISTRICT_KINDS), levy: z.number() })),
  }),
  taxBaseShares: z.object({
    year: z.number().int(),
    sources: sourceIdsSchema,
    homes: z.number(),
    apartments: z.number(),
    businesses: z.number(),
    vacantLand: z.number(),
    farms: z.number(),
  }),
  residents: z.object({
    years: z.string(),
    sources: sourceIdsSchema,
    inHomes: censusEstimateSchema,
    inApartments: censusEstimateSchema,
    inOtherHousing: censusEstimateSchema,
    inGroupQuarters: censusEstimateSchema,
  }),
  income: z.object({
    household: censusIncomeSchema.nullable(),
    family: censusIncomeSchema.nullable(),
    perCapita: censusIncomeSchema.nullable(),
  }),
  demographics: demographicsSchema,
  condominiums: z
    .object({
      year: z.number().int(),
      sources: sourceIdsSchema,
      unitsInLargeComplexes: z.number(),
      shareOfHomesValueInLargeComplexes: z.number(),
    })
    .nullable(),
  typicalHome: z.object({
    year: z.number().int(),
    averageBill: sourcedFigureSchema.nullable(),
    averageAssessment: sourcedFigureSchema.nullable(),
    averageSalePrice: sourcedFigureSchema.nullable(),
    effectiveRate: sourcedFigureSchema,
    shareOfLevy: z.number().positive().nullable(),
    note: z.string().nullable(),
  }),
  equalizedValuePerResident: figureByYearSchema,
  equalizedValue: sourcedFigureSchema,
  debt: z
    .object({
      year: z.number().int(),
      sources: sourceIdsSchema,
      netDebt: z.number(),
      shareOfEqualizedValue: z.number(),
    })
    .nullable(),
  dataNotes: z.array(
    z.object({ topic: z.enum(DATA_NOTE_TOPICS), importance: z.enum(DATA_NOTE_IMPORTANCES), text: z.string() }),
  ),
}) satisfies z.ZodType<TownFacts>;

/**
 * Checks the site's town data (`src/data/towns.json`) and returns each town's facts. Takes the
 * file's parsed JSON. Throws a Zod error naming each field that is missing or of the wrong type.
 */
export function parseTowns(json: unknown): TownFacts[] {
  return z.array(townFactsSchema).parse(json);
}
