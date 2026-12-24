/**
 * The shapes of the data the site shows for one town and one year: its property tax levies, its
 * taxable property by class, and its municipal budget.
 *
 * All amounts are whole US dollars for one budget year.
 */

/** The bodies whose levies make up a property tax bill. */
export type LevyComponent = 'school' | 'municipal' | 'county' | 'library' | 'openSpace';

/** The classes of taxable property, grouped as the site shows them. */
export type PropertyClass = 'homes' | 'apartments' | 'commercial' | 'industrial' | 'other';

/** Where the money in a municipal budget comes from. */
export type RevenueSource =
  'propertyTax' | 'surplus' | 'localRevenues' | 'stateAid' | 'pilots' | 'grants' | 'otherRevenue';

/** What a municipal budget spends on. */
export type SpendingFunction =
  | 'police'
  | 'fireAndEms'
  | 'publicWorks'
  | 'parksAndRecreation'
  | 'generalGovernment'
  | 'insurance'
  | 'pensions'
  | 'utilities'
  | 'debtService'
  | 'capital'
  | 'uncollectedTaxReserve'
  | 'grantFundedPrograms';

/** Where the money in a school district's budget comes from. */
export type SchoolRevenueSource = 'propertyTax' | 'stateAid' | 'federalAid' | 'otherRevenue';

/** What a school district's budget spends on, grouped as the state's spending guide groups it. */
export type SchoolSpendingFunction =
  | 'classroomInstruction'
  | 'specialEducation'
  | 'studentSupport'
  | 'administration'
  | 'operations'
  | 'transportation'
  | 'debtService'
  | 'otherSchoolSpending';

/** One line of a budget: an amount, labeled by its category. */
export type BudgetLine<Category extends string> = {
  category: Category;
  amount: number;
};

/** Everything the site shows about one town's finances in one year. */
export type TownYear = {
  townName: string;
  year: number;

  /** The number of people who live in the town, for figures per resident. */
  population: number;

  /** Whether these figures are made up for designing the site, rather than taken from sources. */
  isMock: boolean;

  /** The amount each body levies on the town's property owners. */
  levies: BudgetLine<LevyComponent>[];

  /** The assessed value of the town's taxable property, by class. */
  assessedValueByClass: BudgetLine<PropertyClass>[];

  /** The average assessed value of a home (property class 2), on which the average bill is levied. */
  averageHomeAssessedValue: number;

  /** The municipal budget's revenues, which equal its appropriations. */
  municipalRevenues: BudgetLine<RevenueSource>[];

  /** The municipal budget's appropriations. */
  municipalSpending: BudgetLine<SpendingFunction>[];

  /** The school district's revenues, which equal its spending. Its property tax is the school levy. */
  schoolRevenues: BudgetLine<SchoolRevenueSource>[];

  /** The school district's spending. */
  schoolSpending: BudgetLine<SchoolSpendingFunction>[];
};
