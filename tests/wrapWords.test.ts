import { describe, expect, it } from 'vitest';

import { wrapWords } from '../src/charts/wrapWords.ts';

describe('wrapWords', () => {
  it('breaks between words so that no line is longer than allowed', () => {
    expect(wrapWords('Tax on homes and apartments', 16)).toEqual(['Tax on homes and', 'apartments']);
    expect(wrapWords('Surplus and reserves', 16)).toEqual(['Surplus and', 'reserves']);
  });

  it('keeps a short label on one line', () => {
    expect(wrapWords('Schools', 12)).toEqual(['Schools']);
  });

  it('gives a word longer than a line a line of its own', () => {
    expect(wrapWords('Administration costs', 8)).toEqual(['Administration', 'costs']);
  });
});
