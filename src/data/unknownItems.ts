/**
 * What a town's file holds that the site's code has no name for yet, such as a new kind of special district.
 *
 * The site still shows the town, with the item counted as "other". The readers of the towns' files report each
 * item, and the pull request for the new data lists them, so that someone can give it a place in the code.
 */

/** An item that the site counts as "other", because its code does not know it. */
export type UnknownItem = {
  kind: 'school account' | 'special district';

  /** What the file calls the item. */
  name: string;
};

/** Takes each unknown item as a reader finds it. */
export type ReportUnknown = (item: UnknownItem) => void;
