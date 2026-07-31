import { computePagination } from '../domain/computePagination';
import type { AppAction, AppState, EditingField, FiltersState, Panel } from './appState';

const PANEL_CYCLE: readonly Panel[] = ['indices', 'filters', 'results'];

const DATE_MATH_PATTERN = /^now-\d+[mhd]$/;
const ISO_8601_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

const INVALID_DATE_MESSAGE = 'formato de fecha invalido (usa ISO-8601 o now-Nm/Nh/Nd)';
const INVALID_TERM_MESSAGE = 'formato esperado campo=valor';

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function nextPanel(current: Panel, direction: 1 | -1): Panel {
  const currentIndex = PANEL_CYCLE.indexOf(current);
  const base = currentIndex === -1 ? 0 : currentIndex;
  const nextIndex = (base + direction + PANEL_CYCLE.length) % PANEL_CYCLE.length;
  return PANEL_CYCLE[nextIndex];
}

/**
 * '' cuenta como "sin limite" (valido). date-math ES: now-Nm/now-Nh/now-Nd (mismo patron que
 * InMemoryEsClient, T3). En cualquier otro caso, exige un ISO-8601 completo con zona horaria.
 */
function isValidDateFilterValue(value: string): boolean {
  if (value === '') return true;
  if (DATE_MATH_PATTERN.test(value)) return true;
  if (!ISO_8601_PATTERN.test(value)) return false;
  return !Number.isNaN(Date.parse(value));
}

function draftForField(filters: FiltersState, field: Exclude<EditingField, null>): string {
  switch (field) {
    case 'query':
      return filters.queryText;
    case 'dateFrom':
      return filters.dateRange.from;
    case 'dateTo':
      return filters.dateRange.to;
    case 'termAdd':
      return '';
  }
}

function commitEdit(filters: FiltersState): FiltersState {
  const { editingField, draft } = filters;

  if (editingField === null) {
    return filters;
  }

  if (editingField === 'query') {
    return { ...filters, queryText: draft, editingField: null, draft: '', validationError: null };
  }

  if (editingField === 'dateFrom') {
    if (!isValidDateFilterValue(draft)) {
      return { ...filters, validationError: INVALID_DATE_MESSAGE };
    }
    return {
      ...filters,
      dateRange: { ...filters.dateRange, from: draft },
      editingField: 'dateTo',
      draft: filters.dateRange.to,
      validationError: null,
    };
  }

  if (editingField === 'dateTo') {
    if (!isValidDateFilterValue(draft)) {
      return { ...filters, validationError: INVALID_DATE_MESSAGE };
    }
    return {
      ...filters,
      dateRange: { ...filters.dateRange, to: draft },
      editingField: null,
      draft: '',
      validationError: null,
    };
  }

  // editingField === 'termAdd'
  const separatorIndex = draft.indexOf('=');
  if (separatorIndex === -1) {
    return { ...filters, validationError: INVALID_TERM_MESSAGE };
  }

  const field = draft.slice(0, separatorIndex).trim();
  const value = draft.slice(separatorIndex + 1).trim();

  return {
    ...filters,
    termFilters: [...filters.termFilters, { field, value }],
    editingField: null,
    draft: '',
    validationError: null,
  };
}

/** Reducer puro. Usa computePagination (T7) para que results.page sea siempre valido. */
export function appReducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case 'FOCUS_NEXT_PANEL':
      return { ...state, focusedPanel: nextPanel(state.focusedPanel, 1) };

    case 'FOCUS_PREV_PANEL':
      return { ...state, focusedPanel: nextPanel(state.focusedPanel, -1) };

    case 'INDICES_LOADING':
      return { ...state, indices: { ...state.indices, status: 'loading', error: null } };

    case 'INDICES_LOADED':
      return {
        ...state,
        indices: { ...state.indices, status: 'success', items: action.items, selectedIndex: 0 },
      };

    case 'INDICES_ERROR':
      return { ...state, indices: { ...state.indices, status: 'error', error: action.error } };

    case 'INDICES_MOVE': {
      const maxIndex = Math.max(state.indices.items.length - 1, 0);
      const selectedIndex = clamp(state.indices.selectedIndex + action.delta, 0, maxIndex);
      return { ...state, indices: { ...state.indices, selectedIndex } };
    }

    case 'SELECT_INDEX':
      return {
        ...state,
        selectedIndexName: action.name,
        results: { ...state.results, page: 0, status: 'loading', error: null },
      };

    case 'FILTERS_MOVE': {
      const focusedRow = clamp(state.filters.focusedRow + action.delta, 0, 2) as 0 | 1 | 2;
      return { ...state, filters: { ...state.filters, focusedRow } };
    }

    case 'FILTERS_START_EDIT':
      return {
        ...state,
        filters: {
          ...state.filters,
          editingField: action.field,
          draft: draftForField(state.filters, action.field),
          validationError: null,
        },
      };

    case 'FILTERS_UPDATE_DRAFT': {
      if (state.filters.editingField === null) return state;
      return { ...state, filters: { ...state.filters, draft: action.value } };
    }

    case 'FILTERS_COMMIT_EDIT':
      return { ...state, filters: commitEdit(state.filters) };

    case 'FILTERS_CANCEL_EDIT':
      return {
        ...state,
        filters: { ...state.filters, editingField: null, draft: '', validationError: null },
      };

    case 'FILTERS_REMOVE_LAST_TERM': {
      if (state.filters.termFilters.length === 0) return state;
      return {
        ...state,
        filters: { ...state.filters, termFilters: state.filters.termFilters.slice(0, -1) },
      };
    }

    case 'RESULTS_MOVE': {
      const maxIndex = Math.max(state.results.hits.length - 1, 0);
      const selectedIndex = clamp(state.results.selectedIndex + action.delta, 0, maxIndex);
      return { ...state, results: { ...state.results, selectedIndex } };
    }

    case 'RESULTS_NEXT_PAGE': {
      const { page } = computePagination(state.results.total, state.results.pageSize, state.results.page + 1);
      return { ...state, results: { ...state.results, page, status: 'loading', error: null } };
    }

    case 'RESULTS_PREV_PAGE': {
      const { page } = computePagination(state.results.total, state.results.pageSize, state.results.page - 1);
      return { ...state, results: { ...state.results, page, status: 'loading', error: null } };
    }

    case 'RESULTS_LOADING':
      return { ...state, results: { ...state.results, status: 'loading', error: null } };

    case 'RESULTS_LOADED':
      return {
        ...state,
        results: {
          ...state.results,
          status: 'success',
          hits: action.hits,
          total: action.total,
          selectedIndex: 0,
        },
      };

    case 'RESULTS_ERROR':
      return { ...state, results: { ...state.results, status: 'error', error: action.error } };

    case 'RESULTS_OPEN_DETAIL': {
      const hit = state.results.hits[state.results.selectedIndex];
      if (!hit) return state;
      return { ...state, focusedPanel: 'detail', selectedDetailHit: hit };
    }

    case 'RESULTS_CLOSE_DETAIL':
      return { ...state, focusedPanel: 'results', selectedDetailHit: null };

    default: {
      const exhaustiveCheck: never = action;
      return exhaustiveCheck;
    }
  }
}
