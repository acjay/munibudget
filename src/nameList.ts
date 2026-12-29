/**
 * Joins names into a phrase, e.g. "Edison, Highland Park and Woodbridge".
 *
 * The locale is British English because American English adds a comma before "and", which the site's own text does
 * not use. Nothing else about the phrase differs between the two.
 */
export const NAME_LIST_FORMAT = new Intl.ListFormat('en-GB', { type: 'conjunction' });
