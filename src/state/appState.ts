import type { EsHit, IndexInfo } from '../es/types';

export type Panel = 'indices' | 'filters' | 'results' | 'detail';
export type Status = 'idle' | 'loading' | 'error' | 'success';

export type EditingField = 'query' | 'dateFrom' | 'dateTo' | 'termAdd' | null;

export interface TermFilter {
  field: string;
  value: string;
}

export interface FiltersState {
  queryText: string;
  /** '' = sin limite */
  dateRange: { from: string; to: string };
  termFilters: TermFilter[];
  editingField: EditingField;
  draft: string;
  focusedRow: 0 | 1 | 2;
  validationError: string | null;
}

export interface IndicesState {
  items: IndexInfo[];
  selectedIndex: number;
  status: Status;
  error: string | null;
}

export interface ResultsState {
  hits: EsHit[];
  total: number;
  page: number;
  selectedIndex: number;
  status: Status;
  error: string | null;
  /** Fijado una unica vez al construir el estado inicial (createInitialState). Ninguna
   * accion del reducer lo modifica durante la sesion. */
  pageSize: number;
}

export interface AppState {
  focusedPanel: Panel;
  selectedIndexName: string | null;
  indices: IndicesState;
  filters: FiltersState;
  results: ResultsState;
  selectedDetailHit: EsHit | null;
}

export type AppAction =
  | { type: 'FOCUS_NEXT_PANEL' }
  | { type: 'FOCUS_PREV_PANEL' }
  | { type: 'INDICES_LOADING' }
  | { type: 'INDICES_LOADED'; items: IndexInfo[] }
  | { type: 'INDICES_ERROR'; error: string }
  | { type: 'INDICES_MOVE'; delta: number }
  | { type: 'SELECT_INDEX'; name: string }
  | { type: 'FILTERS_MOVE'; delta: number }
  | { type: 'FILTERS_START_EDIT'; field: Exclude<EditingField, null> }
  | { type: 'FILTERS_UPDATE_DRAFT'; value: string }
  | { type: 'FILTERS_COMMIT_EDIT' }
  | { type: 'FILTERS_CANCEL_EDIT' }
  | { type: 'FILTERS_REMOVE_LAST_TERM' }
  | { type: 'RESULTS_MOVE'; delta: number }
  | { type: 'RESULTS_NEXT_PAGE' }
  | { type: 'RESULTS_PREV_PAGE' }
  | { type: 'RESULTS_LOADING' }
  | { type: 'RESULTS_LOADED'; hits: EsHit[]; total: number }
  | { type: 'RESULTS_ERROR'; error: string }
  | { type: 'RESULTS_OPEN_DETAIL' }
  | { type: 'RESULTS_CLOSE_DETAIL' };

/**
 * Puebla results.pageSize a partir de la config (parametro pageSize) y dispone el resto de
 * campos en sus valores por defecto. pageSize es inmutable durante toda la sesion: ninguna
 * accion del reducer lo modifica.
 */
export function createInitialState(pageSize: number): AppState {
  return {
    focusedPanel: 'indices',
    selectedIndexName: null,
    indices: {
      items: [],
      selectedIndex: 0,
      status: 'idle',
      error: null,
    },
    filters: {
      queryText: '',
      dateRange: { from: '', to: '' },
      termFilters: [],
      editingField: null,
      draft: '',
      focusedRow: 0,
      validationError: null,
    },
    results: {
      hits: [],
      total: 0,
      page: 0,
      selectedIndex: 0,
      status: 'idle',
      error: null,
      pageSize,
    },
    selectedDetailHit: null,
  };
}
