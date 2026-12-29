/**
 * The towns that the reader chose last, kept in the browser's local storage, so that a repeat visit to the site's root
 * opens them again. Nothing is sent anywhere.
 *
 * It also keeps whether the reader went back to the home page, which the root then opens instead, with the same towns
 * already chosen there.
 */

import { z } from 'zod';

import { TOWNS } from './data/towns.ts';
import { knownComparedKeys, type TownSelection } from './townSelection.ts';

/** The name that the towns are stored under. */
const STORAGE_KEY = 'munibudget.towns';

/** What is stored: the towns' keys, and whether the reader was last on the home page. */
const storedSchema = z.object({
  focal: z.string(),
  compared: z.array(z.string()),
  isAtHome: z.boolean(),
});

/** The towns that the reader chose last, and whether they were last on the home page. */
export type RememberedTowns = {
  selection: TownSelection;
  isAtHome: boolean;
};

/** Reads stored text. Null if it is not in the expected form, or if the site no longer has the town. */
export function parseRemembered(text: string | null): RememberedTowns | null {
  let stored: unknown;
  try {
    stored = JSON.parse(text ?? 'null');
  } catch {
    return null;
  }

  const parsed = storedSchema.safeParse(stored);
  const focal = parsed.success ? TOWNS.find((town) => town.key === parsed.data.focal) : undefined;
  if (!parsed.success || !focal) {
    return null;
  }

  return {
    selection: { focal, comparedKeys: knownComparedKeys(focal, parsed.data.compared) },
    isAtHome: parsed.data.isAtHome,
  };
}

/** The text to store for `parseRemembered` to read. */
export function formatRemembered({ selection, isAtHome }: RememberedTowns): string {
  const stored: z.infer<typeof storedSchema> = {
    focal: selection.focal.key,
    compared: selection.comparedKeys,
    isAtHome,
  };

  return JSON.stringify(stored);
}

/** The remembered towns, or null if there are none, or if the browser does not allow storage. */
export function readRememberedTowns(): RememberedTowns | null {
  try {
    return parseRemembered(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

/** Remembers the reader's towns. If the browser does not allow storage, nothing is remembered. */
export function rememberTowns(remembered: RememberedTowns): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, formatRemembered(remembered));
  } catch {
    // A private window or a full store only costs the reader a repeat of their choice.
  }
}
