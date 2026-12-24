import type { TownYear } from '../types.ts';

/**
 * Made-up figures shaped like Metuchen's, for designing the site before the real data is collected.
 * They are round and roughly in proportion, but they are not Metuchen's actual budget, and the page
 * says so wherever they are shown.
 */
export const MOCK_METUCHEN: TownYear = {
  townName: 'Metuchen',
  year: 2026,
  isMock: true,

  levies: [
    { category: 'school', amount: 62_000_000 },
    { category: 'municipal', amount: 25_000_000 },
    { category: 'county', amount: 15_500_000 },
    { category: 'library', amount: 3_000_000 },
    { category: 'openSpace', amount: 1_600_000 },
  ],

  assessedValueByClass: [
    { category: 'homes', amount: 3_340_000_000 },
    { category: 'apartments', amount: 345_000_000 },
    { category: 'commercial', amount: 515_000_000 },
    { category: 'industrial', amount: 42_000_000 },
    { category: 'other', amount: 42_000_000 },
  ],

  averageHomeAssessedValue: 560_000,

  municipalRevenues: [
    { category: 'propertyTax', amount: 25_000_000 },
    { category: 'surplus', amount: 4_300_000 },
    { category: 'localRevenues', amount: 2_600_000 },
    { category: 'pilots', amount: 1_800_000 },
    { category: 'stateAid', amount: 1_600_000 },
    { category: 'grants', amount: 1_200_000 },
    { category: 'otherRevenue', amount: 1_000_000 },
  ],

  municipalSpending: [
    { category: 'police', amount: 9_500_000 },
    { category: 'publicWorks', amount: 6_000_000 },
    { category: 'generalGovernment', amount: 4_500_000 },
    { category: 'insurance', amount: 4_200_000 },
    { category: 'debtService', amount: 3_600_000 },
    { category: 'pensions', amount: 3_400_000 },
    { category: 'parksAndRecreation', amount: 1_800_000 },
    { category: 'fireAndEms', amount: 1_400_000 },
    { category: 'grantFundedPrograms', amount: 1_200_000 },
    { category: 'utilities', amount: 900_000 },
    { category: 'capital', amount: 600_000 },
    { category: 'uncollectedTaxReserve', amount: 400_000 },
  ],
};
