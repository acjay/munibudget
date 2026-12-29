/** The properties of a link to another page of the site, which switches to it without loading the site again. */

import type { MouseEvent } from 'react';

export type PageLink = {
  href: string;
  onClick: (event: MouseEvent<HTMLAnchorElement>) => void;
};
