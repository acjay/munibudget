/**
 * What the reader chose to see in the overview's section on the cost of local services (see `WhoPays`): which services,
 * what splits the bars, and the measure. The page's address names each choice that is not the default, so that a link
 * opens the same view (`&services=schools&split=use&measure=student`).
 */

import { z } from 'zod';

import type { ServiceScope } from './budget/serviceCosts.ts';
import type { CostMeasure } from './metrics/costMetrics.ts';

/** What the bars split the cost by: who pays, or what it pays for. */
export type CostSplit = 'payer' | 'use';

/** The reader's choices. */
export type CostView = {
  scope: ServiceScope;
  split: CostSplit;
  measure: CostMeasure;
};

/** What the section shows until the reader chooses. */
export const DEFAULT_COST_VIEW: CostView = { scope: 'all', split: 'payer', measure: 'resident' };

/** The query parameter that names each choice. */
const PARAMETERS = { scope: 'services', split: 'split', measure: 'measure' } as const satisfies Record<
  keyof CostView,
  string
>;

/** The choices as an address names them. One that is missing or unknown is the default. */
const costViewSchema = z.object({
  scope: z.enum(['all', 'schools', 'town', 'county']).catch(DEFAULT_COST_VIEW.scope),
  split: z.enum(['payer', 'use']).catch(DEFAULT_COST_VIEW.split),
  measure: z.enum(['resident', 'household', 'student', 'share']).catch(DEFAULT_COST_VIEW.measure),
}) satisfies z.ZodType<CostView>;

/** The choices that an address's query names. */
export function costViewFrom(parameters: URLSearchParams): CostView {
  return costViewSchema.parse({
    scope: parameters.get(PARAMETERS.scope),
    split: parameters.get(PARAMETERS.split),
    measure: parameters.get(PARAMETERS.measure),
  });
}

/** The query parameters for the choices that are not the default, each starting with `&`. */
export function costViewQuery(view: CostView): string {
  // Only the schools have costs per student. The section shows costs per resident for the other services, so the
  // address does too.
  const shown: CostView =
    view.measure === 'student' && view.scope !== 'schools' ? { ...view, measure: 'resident' } : view;

  return (['scope', 'split', 'measure'] as const)
    .filter((choice) => shown[choice] !== DEFAULT_COST_VIEW[choice])
    .map((choice) => `&${PARAMETERS[choice]}=${shown[choice]}`)
    .join('');
}
