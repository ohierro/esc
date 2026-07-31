import { describe, expect, it } from 'vitest';
import { computeLayout } from './computeLayout';

describe('computeLayout', () => {
  it('(80,24) da topRowHeight:6, resultsHeight:18, filtersWidth:40, indicesWidth:40', () => {
    expect(computeLayout(80, 24)).toEqual({
      topRowHeight: 6,
      resultsHeight: 18,
      filtersWidth: 40,
      indicesWidth: 40,
    });
  });

  it('(120,40) da topRowHeight:10, resultsHeight:30, filtersWidth:60, indicesWidth:60', () => {
    expect(computeLayout(120, 40)).toEqual({
      topRowHeight: 10,
      resultsHeight: 30,
      filtersWidth: 60,
      indicesWidth: 60,
    });
  });

  it('(80,10) da topRowHeight:6, resultsHeight:4, filtersWidth:40, indicesWidth:40', () => {
    expect(computeLayout(80, 10)).toEqual({
      topRowHeight: 6,
      resultsHeight: 4,
      filtersWidth: 40,
      indicesWidth: 40,
    });
  });

  it('(20,4) caso limite: el clamp da resultsHeight exactamente 1 (sin clamp daria -2)', () => {
    expect(computeLayout(20, 4)).toEqual({
      topRowHeight: 6,
      resultsHeight: 1,
      filtersWidth: 10,
      indicesWidth: 10,
    });
  });
});
