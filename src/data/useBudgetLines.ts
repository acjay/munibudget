/** A hook that downloads the lines of a town's budgets, the first time that a component using it is shown for that town. */

import { useEffect, useState } from 'react';

import { parseBudgetLines, type TownBudgetLines } from './budgetLines.ts';

/** The lines, once they have downloaded, or whether they are still on their way or could not be loaded. */
export type BudgetLinesState = { kind: 'loading' } | { kind: 'ready'; lines: TownBudgetLines } | { kind: 'failed' };

/** A function for each town's file, by the file's path, that downloads it. */
const LOADERS = import.meta.glob('./budget-lines/*.json', { import: 'default' });

/** Downloads a town's lines. Takes the town's key. Rejects if there is no such file, or it cannot be downloaded or read. */
export async function loadBudgetLines(townKey: string): Promise<TownBudgetLines> {
  const load = LOADERS[`./budget-lines/${townKey}.json`];
  if (!load) {
    throw new Error(`There is no file of budget lines for ${townKey}.`);
  }

  return parseBudgetLines(await load());
}

export function useBudgetLines(townKey: string): BudgetLinesState {
  // The town that the lines are for is kept with them, so that another town's are never shown while its own load.
  const [loaded, setLoaded] = useState<{ townKey: string; state: BudgetLinesState } | null>(null);

  useEffect(() => {
    let isCurrent = true;
    loadBudgetLines(townKey)
      .then((lines): BudgetLinesState => ({ kind: 'ready', lines }))
      .catch((): BudgetLinesState => ({ kind: 'failed' }))
      .then((state) => {
        if (isCurrent) {
          setLoaded({ townKey, state });
        }
      });

    return () => {
      isCurrent = false;
    };
  }, [townKey]);

  return loaded?.townKey === townKey ? loaded.state : { kind: 'loading' };
}
