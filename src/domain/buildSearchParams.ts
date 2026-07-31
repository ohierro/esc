import type { SearchParams } from '../es/types';

/**
 * Subconjunto de FiltersState (T9) que buildSearchParams necesita. Se define localmente para no
 * acoplar esta tarea (T8) a src/state/appState.ts, que no forma parte de su alcance/dependencias.
 */
export interface FiltersInput {
  queryText: string;
  dateRange: { from: string; to: string };
  termFilters: Array<{ field: string; value: string }>;
}

export interface PaginationInput {
  from: number;
  size: number;
}

/** Mapea FiltersState a SearchParams: recorta queryText, omite claves vacias. */
export function buildSearchParams(
  filters: FiltersInput,
  index: string,
  pagination: PaginationInput,
  defaultDateField: string,
): SearchParams {
  const params: SearchParams = {
    index,
    from: pagination.from,
    size: pagination.size,
  };

  const trimmedQueryText = filters.queryText.trim();
  if (trimmedQueryText !== '') {
    params.queryText = trimmedQueryText;
  }

  const { from, to } = filters.dateRange;
  if (from !== '' || to !== '') {
    params.dateRange = { field: defaultDateField };
    if (from !== '') params.dateRange.from = from;
    if (to !== '') params.dateRange.to = to;
  }

  if (filters.termFilters.length > 0) {
    params.termFilters = filters.termFilters.map((filter) => ({ ...filter }));
  }

  return params;
}
