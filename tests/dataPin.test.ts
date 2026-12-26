/** Tests for the pin that names the data the site is built from. */

import { describe, expect, it } from 'vitest';

import { parsePin, readPin } from '../scripts/data-pin.ts';

describe('the data pin', () => {
  it('in this repository is well formed', () => {
    expect(readPin().repository).toBe('acjay/munibudget-data');
  });

  it('must name a full commit, because a branch or a short hash could come to mean other data', () => {
    expect(() => parsePin('{ "repository": "acjay/munibudget-data", "commit": "main" }')).toThrow(/commit/);
    expect(() => parsePin('{ "repository": "acjay/munibudget-data", "commit": "53c5278" }')).toThrow(/commit/);
  });
});
