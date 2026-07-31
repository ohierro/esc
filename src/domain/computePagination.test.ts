import { describe, expect, it } from 'vitest';
import { computePagination } from './computePagination';

describe('computePagination', () => {
  it('(45,20,0) da page:0, totalPages:3, from:0, size:20', () => {
    expect(computePagination(45, 20, 0)).toEqual({ page: 0, totalPages: 3, from: 0, size: 20 });
  });

  it('(45,20,5) da page:2, totalPages:3, from:40, size:20', () => {
    expect(computePagination(45, 20, 5)).toEqual({ page: 2, totalPages: 3, from: 40, size: 20 });
  });

  it('(0,20,0) da page:0, totalPages:1, from:0, size:20', () => {
    expect(computePagination(0, 20, 0)).toEqual({ page: 0, totalPages: 1, from: 0, size: 20 });
  });

  it('pageSize <= 0 lanza RangeError', () => {
    expect(() => computePagination(45, 0, 0)).toThrow(RangeError);
    expect(() => computePagination(45, -1, 0)).toThrow(RangeError);
  });

  it('requestedPage negativo se clampa a 0', () => {
    expect(computePagination(45, 20, -3)).toEqual({ page: 0, totalPages: 3, from: 0, size: 20 });
  });
});
