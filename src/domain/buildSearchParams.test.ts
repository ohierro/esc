import { describe, expect, it } from 'vitest';
import { buildSearchParams } from './buildSearchParams';
import type { FiltersInput } from './buildSearchParams';

const emptyFilters: FiltersInput = {
  queryText: '',
  dateRange: { from: '', to: '' },
  termFilters: [],
};

describe('buildSearchParams', () => {
  it('con filtros vacios produce solo index, from y size, sin queryText/dateRange/termFilters', () => {
    const params = buildSearchParams(emptyFilters, 'logs', { from: 0, size: 20 }, '@timestamp');

    expect(params).toEqual({ index: 'logs', from: 0, size: 20 });
    expect(params).not.toHaveProperty('queryText');
    expect(params).not.toHaveProperty('dateRange');
    expect(params).not.toHaveProperty('termFilters');
  });

  it('queryText de solo espacios se omite del resultado', () => {
    const params = buildSearchParams(
      { ...emptyFilters, queryText: '   ' },
      'logs',
      { from: 0, size: 20 },
      '@timestamp',
    );

    expect(params).not.toHaveProperty('queryText');
  });

  it("dateRange con from:'now-1h', to:'' produce dateRange con field=defaultDateField y from, sin to", () => {
    const params = buildSearchParams(
      { ...emptyFilters, dateRange: { from: 'now-1h', to: '' } },
      'logs',
      { from: 0, size: 20 },
      '@timestamp',
    );

    expect(params.dateRange).toEqual({ field: '@timestamp', from: 'now-1h' });
    expect(params.dateRange).not.toHaveProperty('to');
  });

  it('2 termFilters se copian sin modificar, en el mismo orden', () => {
    const termFilters = [
      { field: 'level', value: 'ERROR' },
      { field: 'service', value: 'api' },
    ];

    const params = buildSearchParams({ ...emptyFilters, termFilters }, 'logs', { from: 0, size: 20 }, '@timestamp');

    expect(params.termFilters).toEqual(termFilters);
  });
});
