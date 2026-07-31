import { describe, expect, it } from 'vitest';
import { appReducer } from './appReducer';
import { createInitialState } from './appState';
import type { AppState } from './appState';
import type { EsHit, IndexInfo } from '../es/types';

type PartialState = {
  focusedPanel?: AppState['focusedPanel'];
  selectedIndexName?: string | null;
  indices?: Partial<AppState['indices']>;
  filters?: Partial<AppState['filters']>;
  results?: Partial<AppState['results']>;
  selectedDetailHit?: AppState['selectedDetailHit'];
};

function makeState(overrides: PartialState = {}): AppState {
  const base = createInitialState(20);
  return {
    ...base,
    ...(overrides.focusedPanel !== undefined ? { focusedPanel: overrides.focusedPanel } : {}),
    ...(overrides.selectedIndexName !== undefined ? { selectedIndexName: overrides.selectedIndexName } : {}),
    indices: { ...base.indices, ...overrides.indices },
    filters: { ...base.filters, ...overrides.filters },
    results: { ...base.results, ...overrides.results },
    ...(overrides.selectedDetailHit !== undefined ? { selectedDetailHit: overrides.selectedDetailHit } : {}),
  };
}

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value as Record<string, unknown>).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

const indexA: IndexInfo = { name: 'alpha', docsCount: 10, health: 'green' };
const indexB: IndexInfo = { name: 'beta', docsCount: 20, health: 'yellow' };
const indexC: IndexInfo = { name: 'gamma', docsCount: 30, health: 'red' };

const hit0: EsHit = { id: '0', index: 'logs', score: 1, source: { msg: 'a' } };
const hit1: EsHit = { id: '1', index: 'logs', score: 2, source: { msg: 'b' } };
const hit2: EsHit = { id: '2', index: 'logs', score: 3, source: { msg: 'c' } };

describe('appReducer', () => {
  describe('pureza (no muta el estado de entrada, misma entrada -> misma salida)', () => {
    it('no muta un estado congelado al procesar varias acciones representativas', () => {
      const frozen = deepFreeze(
        makeState({
          indices: { items: [indexA, indexB], selectedIndex: 0 },
          results: { hits: [hit0, hit1], total: 2, selectedIndex: 0 },
        }),
      );

      expect(() => appReducer(frozen, { type: 'INDICES_MOVE', delta: 1 })).not.toThrow();
      expect(() => appReducer(frozen, { type: 'FOCUS_NEXT_PANEL' })).not.toThrow();
      expect(() => appReducer(frozen, { type: 'RESULTS_MOVE', delta: 1 })).not.toThrow();
      expect(() => appReducer(frozen, { type: 'RESULTS_OPEN_DETAIL' })).not.toThrow();

      // El objeto congelado sigue teniendo sus valores originales tras cada dispatch.
      expect(frozen.indices.selectedIndex).toBe(0);
      expect(frozen.focusedPanel).toBe('indices');
      expect(frozen.results.selectedIndex).toBe(0);
      expect(frozen.selectedDetailHit).toBeNull();
    });

    it('misma entrada produce la misma salida (deep equal) en llamadas repetidas', () => {
      const state = makeState({ indices: { items: [indexA, indexB], selectedIndex: 0 } });
      const result1 = appReducer(state, { type: 'INDICES_MOVE', delta: 1 });
      const result2 = appReducer(state, { type: 'INDICES_MOVE', delta: 1 });

      expect(result1).toEqual(result2);
      expect(result1).not.toBe(state);
    });
  });

  describe('FOCUS_NEXT_PANEL / FOCUS_PREV_PANEL', () => {
    it('FOCUS_NEXT_PANEL cicla indices -> filters -> results -> indices', () => {
      let state = makeState({ focusedPanel: 'indices' });
      state = appReducer(state, { type: 'FOCUS_NEXT_PANEL' });
      expect(state.focusedPanel).toBe('filters');

      state = appReducer(state, { type: 'FOCUS_NEXT_PANEL' });
      expect(state.focusedPanel).toBe('results');

      state = appReducer(state, { type: 'FOCUS_NEXT_PANEL' });
      expect(state.focusedPanel).toBe('indices');
    });

    it('FOCUS_NEXT_PANEL nunca entra a detail', () => {
      const panels: Array<AppState['focusedPanel']> = ['indices', 'filters', 'results'];
      for (const panel of panels) {
        const result = appReducer(makeState({ focusedPanel: panel }), { type: 'FOCUS_NEXT_PANEL' });
        expect(result.focusedPanel).not.toBe('detail');
      }
    });

    it('FOCUS_PREV_PANEL cicla en sentido inverso: indices -> results -> filters -> indices', () => {
      let state = makeState({ focusedPanel: 'indices' });
      state = appReducer(state, { type: 'FOCUS_PREV_PANEL' });
      expect(state.focusedPanel).toBe('results');

      state = appReducer(state, { type: 'FOCUS_PREV_PANEL' });
      expect(state.focusedPanel).toBe('filters');

      state = appReducer(state, { type: 'FOCUS_PREV_PANEL' });
      expect(state.focusedPanel).toBe('indices');
    });
  });

  describe('INDICES_LOADING / INDICES_LOADED / INDICES_ERROR', () => {
    it('INDICES_LOADING pone indices.status en loading', () => {
      const state = appReducer(makeState({ indices: { status: 'idle' } }), { type: 'INDICES_LOADING' });
      expect(state.indices.status).toBe('loading');
    });

    it('INDICES_LOADED(items) pone status success, fija items y resetea selectedIndex a 0', () => {
      const initial = makeState({ indices: { status: 'loading', selectedIndex: 2 } });
      const state = appReducer(initial, { type: 'INDICES_LOADED', items: [indexA, indexB, indexC] });

      expect(state.indices.status).toBe('success');
      expect(state.indices.items).toEqual([indexA, indexB, indexC]);
      expect(state.indices.selectedIndex).toBe(0);
    });

    it('INDICES_ERROR(msg) pone status error y guarda el mensaje', () => {
      const state = appReducer(makeState({ indices: { status: 'loading' } }), {
        type: 'INDICES_ERROR',
        error: 'boom',
      });

      expect(state.indices.status).toBe('error');
      expect(state.indices.error).toBe('boom');
    });
  });

  describe('INDICES_MOVE', () => {
    it('mueve selectedIndex clampado en [0, items.length-1] sin wrap', () => {
      const initial = makeState({ indices: { items: [indexA, indexB, indexC], selectedIndex: 1 } });

      const moved = appReducer(initial, { type: 'INDICES_MOVE', delta: -1 });
      expect(moved.indices.selectedIndex).toBe(0);

      const movedAgain = appReducer(moved, { type: 'INDICES_MOVE', delta: -1 });
      expect(movedAgain.indices.selectedIndex).toBe(0); // clamp inferior, sin wrap

      const movedUp = appReducer(initial, { type: 'INDICES_MOVE', delta: 5 });
      expect(movedUp.indices.selectedIndex).toBe(2); // clamp superior, sin wrap
    });

    it('con items.length===0 deja selectedIndex=0 y no lanza', () => {
      const initial = makeState({ indices: { items: [], selectedIndex: 0 } });
      expect(() => appReducer(initial, { type: 'INDICES_MOVE', delta: 1 })).not.toThrow();
      expect(() => appReducer(initial, { type: 'INDICES_MOVE', delta: -1 })).not.toThrow();

      const result = appReducer(initial, { type: 'INDICES_MOVE', delta: 1 });
      expect(result.indices.selectedIndex).toBe(0);
    });
  });

  describe('SELECT_INDEX', () => {
    it('fija selectedIndexName, resetea results.page a 0 y pone results.status en loading', () => {
      const initial = makeState({ results: { page: 2, status: 'success' } });
      const state = appReducer(initial, { type: 'SELECT_INDEX', name: 'alpha' });

      expect(state.selectedIndexName).toBe('alpha');
      expect(state.results.page).toBe(0);
      expect(state.results.status).toBe('loading');
    });
  });

  describe('FILTERS_MOVE', () => {
    it('mueve focusedRow clampado en [0,2] sin wrap', () => {
      const initial = makeState({ filters: { focusedRow: 1 } });

      const up = appReducer(initial, { type: 'FILTERS_MOVE', delta: -1 });
      expect(up.filters.focusedRow).toBe(0);

      const upAgain = appReducer(up, { type: 'FILTERS_MOVE', delta: -1 });
      expect(upAgain.filters.focusedRow).toBe(0);

      const down = appReducer(initial, { type: 'FILTERS_MOVE', delta: 5 });
      expect(down.filters.focusedRow).toBe(2);
    });
  });

  describe('FILTERS_START_EDIT', () => {
    it("('query') fija editingField='query' y draft=filters.queryText", () => {
      const initial = makeState({ filters: { queryText: 'hola mundo' } });
      const state = appReducer(initial, { type: 'FILTERS_START_EDIT', field: 'query' });

      expect(state.filters.editingField).toBe('query');
      expect(state.filters.draft).toBe('hola mundo');
    });

    it("('dateFrom') fija editingField='dateFrom' y draft=filters.dateRange.from", () => {
      const initial = makeState({ filters: { dateRange: { from: 'now-1h', to: '' } } });
      const state = appReducer(initial, { type: 'FILTERS_START_EDIT', field: 'dateFrom' });

      expect(state.filters.editingField).toBe('dateFrom');
      expect(state.filters.draft).toBe('now-1h');
    });
  });

  describe('FILTERS_UPDATE_DRAFT', () => {
    it("('abc') actualiza draft sin tocar el valor comprometido", () => {
      const initial = makeState({ filters: { editingField: 'query', draft: '', queryText: 'original' } });
      const state = appReducer(initial, { type: 'FILTERS_UPDATE_DRAFT', value: 'abc' });

      expect(state.filters.draft).toBe('abc');
      expect(state.filters.queryText).toBe('original');
    });
  });

  describe('FILTERS_COMMIT_EDIT - query', () => {
    it("copia draft a queryText, limpia editingField y draft", () => {
      const initial = makeState({
        filters: { editingField: 'query', draft: 'nuevo texto', queryText: 'viejo' },
      });
      const state = appReducer(initial, { type: 'FILTERS_COMMIT_EDIT' });

      expect(state.filters.queryText).toBe('nuevo texto');
      expect(state.filters.editingField).toBeNull();
      expect(state.filters.draft).toBe('');
    });
  });

  describe('FILTERS_COMMIT_EDIT - transicion dateFrom -> dateTo', () => {
    it("commit con editingField='dateFrom' y draft valido pasa a dateTo, fija draft al 'to' actual (no al 'from' recien comprometido)", () => {
      const initial = makeState({
        filters: {
          editingField: 'dateFrom',
          draft: 'now-15m',
          dateRange: { from: '', to: '2026-01-01T00:00:00Z' },
        },
      });

      const state = appReducer(initial, { type: 'FILTERS_COMMIT_EDIT' });

      expect(state.filters.dateRange.from).toBe('now-15m');
      expect(state.filters.editingField).toBe('dateTo');
      // El draft es el 'to' ya existente, no el 'from' que se acaba de comprometer.
      expect(state.filters.draft).toBe('2026-01-01T00:00:00Z');
      expect(state.filters.validationError).toBeNull();
    });

    it("commit con editingField='dateFrom' y draft ISO-8601 valido tambien pasa a dateTo", () => {
      const initial = makeState({
        filters: {
          editingField: 'dateFrom',
          draft: '2026-07-31T00:00:00Z',
          dateRange: { from: '', to: '' },
        },
      });

      const state = appReducer(initial, { type: 'FILTERS_COMMIT_EDIT' });

      expect(state.filters.dateRange.from).toBe('2026-07-31T00:00:00Z');
      expect(state.filters.editingField).toBe('dateTo');
    });

    it("commit con editingField='dateFrom' y draft invalido mantiene editingField y fija validationError; from no se modifica", () => {
      const initial = makeState({
        filters: {
          editingField: 'dateFrom',
          draft: 'not-a-date',
          dateRange: { from: 'valor-previo', to: '' },
        },
      });

      const state = appReducer(initial, { type: 'FILTERS_COMMIT_EDIT' });

      expect(state.filters.editingField).toBe('dateFrom');
      expect(state.filters.dateRange.from).toBe('valor-previo');
      expect(state.filters.validationError).toBeTruthy();
    });

    it('fija el mensaje literal exacto fijado por el plan para dateFrom invalido', () => {
      const initial = makeState({
        filters: { editingField: 'dateFrom', draft: 'not-a-date', dateRange: { from: '', to: '' } },
      });

      const state = appReducer(initial, { type: 'FILTERS_COMMIT_EDIT' });

      expect(state.filters.validationError).toBe('formato de fecha invalido (usa ISO-8601 o now-Nm/Nh/Nd)');
    });

    it("'now-15' (sin unidad) tambien es invalido", () => {
      const initial = makeState({
        filters: { editingField: 'dateFrom', draft: 'now-15', dateRange: { from: '', to: '' } },
      });

      const state = appReducer(initial, { type: 'FILTERS_COMMIT_EDIT' });

      expect(state.filters.editingField).toBe('dateFrom');
      expect(state.filters.dateRange.from).toBe('');
      expect(state.filters.validationError).toBeTruthy();
    });

    it("commit con editingField='dateTo' y draft valido copia a dateRange.to, limpia editingField/draft/validationError y cierra la edicion", () => {
      const initial = makeState({
        filters: {
          editingField: 'dateTo',
          draft: '2026-08-01T00:00:00Z',
          dateRange: { from: 'now-15m', to: '' },
          validationError: null,
        },
      });

      const state = appReducer(initial, { type: 'FILTERS_COMMIT_EDIT' });

      expect(state.filters.dateRange.to).toBe('2026-08-01T00:00:00Z');
      expect(state.filters.editingField).toBeNull();
      expect(state.filters.draft).toBe('');
      expect(state.filters.validationError).toBeNull();
    });

    it("commit con editingField='dateTo' y draft invalido mantiene editingField='dateTo', fija validationError y no cierra la edicion; to no se modifica", () => {
      const initial = makeState({
        filters: {
          editingField: 'dateTo',
          draft: 'not-a-date',
          dateRange: { from: 'now-15m', to: 'valor-previo' },
        },
      });

      const state = appReducer(initial, { type: 'FILTERS_COMMIT_EDIT' });

      expect(state.filters.editingField).toBe('dateTo');
      expect(state.filters.dateRange.to).toBe('valor-previo');
      expect(state.filters.validationError).toBeTruthy();
    });

    it('fija el mismo mensaje literal exacto para dateTo invalido', () => {
      const initial = makeState({
        filters: { editingField: 'dateTo', draft: 'not-a-date', dateRange: { from: 'now-15m', to: '' } },
      });

      const state = appReducer(initial, { type: 'FILTERS_COMMIT_EDIT' });

      expect(state.filters.validationError).toBe('formato de fecha invalido (usa ISO-8601 o now-Nm/Nh/Nd)');
    });
  });

  describe('FILTERS_COMMIT_EDIT - termAdd', () => {
    it("con draft='campo=valor' anade {field,value} a termFilters y cierra edicion", () => {
      const initial = makeState({
        filters: { editingField: 'termAdd', draft: 'campo=valor', termFilters: [] },
      });

      const state = appReducer(initial, { type: 'FILTERS_COMMIT_EDIT' });

      expect(state.filters.termFilters).toEqual([{ field: 'campo', value: 'valor' }]);
      expect(state.filters.editingField).toBeNull();
      expect(state.filters.draft).toBe('');
    });

    it('con draft sin signo igual mantiene editingField=termAdd y fija validationError', () => {
      const initial = makeState({
        filters: { editingField: 'termAdd', draft: 'sin-igual', termFilters: [] },
      });

      const state = appReducer(initial, { type: 'FILTERS_COMMIT_EDIT' });

      expect(state.filters.editingField).toBe('termAdd');
      expect(state.filters.termFilters).toEqual([]);
      expect(state.filters.validationError).toBeTruthy();
    });
  });

  describe('FILTERS_CANCEL_EDIT', () => {
    it('limpia editingField, draft y validationError sin modificar los valores ya comprometidos', () => {
      const initial = makeState({
        filters: {
          editingField: 'query',
          draft: 'borrador sin guardar',
          validationError: 'algun error previo',
          queryText: 'valor comprometido',
        },
      });

      const state = appReducer(initial, { type: 'FILTERS_CANCEL_EDIT' });

      expect(state.filters.editingField).toBeNull();
      expect(state.filters.draft).toBe('');
      expect(state.filters.validationError).toBeNull();
      expect(state.filters.queryText).toBe('valor comprometido');
    });
  });

  describe('FILTERS_REMOVE_LAST_TERM', () => {
    it('con lista no vacia elimina el ultimo elemento', () => {
      const initial = makeState({
        filters: {
          termFilters: [
            { field: 'a', value: '1' },
            { field: 'b', value: '2' },
          ],
        },
      });

      const state = appReducer(initial, { type: 'FILTERS_REMOVE_LAST_TERM' });

      expect(state.filters.termFilters).toEqual([{ field: 'a', value: '1' }]);
    });

    it('con lista vacia es no-op', () => {
      const initial = makeState({ filters: { termFilters: [] } });
      const state = appReducer(initial, { type: 'FILTERS_REMOVE_LAST_TERM' });

      expect(state.filters.termFilters).toEqual([]);
    });
  });

  describe('RESULTS_MOVE', () => {
    it('clampa selectedIndex en [0, hits.length-1] sin wrap', () => {
      const initial = makeState({ results: { hits: [hit0, hit1, hit2], selectedIndex: 2 } });

      const movedDown = appReducer(initial, { type: 'RESULTS_MOVE', delta: 1 });
      expect(movedDown.results.selectedIndex).toBe(2); // clamp superior, sin wrap

      const movedUp = appReducer(initial, { type: 'RESULTS_MOVE', delta: -5 });
      expect(movedUp.results.selectedIndex).toBe(0); // clamp inferior, sin wrap
    });

    it('con hits.length===0 deja selectedIndex=0', () => {
      const initial = makeState({ results: { hits: [], selectedIndex: 0 } });
      const state = appReducer(initial, { type: 'RESULTS_MOVE', delta: 1 });

      expect(state.results.selectedIndex).toBe(0);
    });
  });

  describe('RESULTS_NEXT_PAGE / RESULTS_PREV_PAGE', () => {
    it('recalcula page con computePagination(total, pageSize, page+1), no toca pageSize y pone status=loading', () => {
      const initial = makeState({ results: { total: 45, pageSize: 20, page: 0, status: 'success' } });
      const state = appReducer(initial, { type: 'RESULTS_NEXT_PAGE' });

      expect(state.results.page).toBe(1);
      expect(state.results.pageSize).toBe(20);
      expect(state.results.status).toBe('loading');
    });

    it('no avanza mas alla de la ultima pagina (clamp de computePagination)', () => {
      const initial = makeState({ results: { total: 45, pageSize: 20, page: 2 } });
      const state = appReducer(initial, { type: 'RESULTS_NEXT_PAGE' });

      expect(state.results.page).toBe(2);
    });

    it('no toca hits ni total', () => {
      const initial = makeState({
        results: { total: 45, pageSize: 20, page: 0, hits: [hit0, hit1], status: 'success' },
      });
      const state = appReducer(initial, { type: 'RESULTS_NEXT_PAGE' });

      expect(state.results.hits).toEqual([hit0, hit1]);
      expect(state.results.total).toBe(45);
    });

    it('RESULTS_PREV_PAGE recalcula page con page-1 y pone status=loading', () => {
      const initial = makeState({ results: { total: 45, pageSize: 20, page: 2, status: 'success' } });
      const state = appReducer(initial, { type: 'RESULTS_PREV_PAGE' });

      expect(state.results.page).toBe(1);
      expect(state.results.status).toBe('loading');
    });

    it('no retrocede antes de la primera pagina', () => {
      const initial = makeState({ results: { total: 45, pageSize: 20, page: 0 } });
      const state = appReducer(initial, { type: 'RESULTS_PREV_PAGE' });

      expect(state.results.page).toBe(0);
    });
  });

  describe('RESULTS_LOADING', () => {
    it('pone results.status=loading sin tocar hits, total, page, selectedIndex ni pageSize', () => {
      const initial = makeState({
        results: {
          status: 'idle',
          hits: [hit0, hit1],
          total: 2,
          page: 1,
          selectedIndex: 1,
          pageSize: 20,
        },
      });

      const state = appReducer(initial, { type: 'RESULTS_LOADING' });

      expect(state.results.status).toBe('loading');
      expect(state.results.hits).toEqual([hit0, hit1]);
      expect(state.results.total).toBe(2);
      expect(state.results.page).toBe(1);
      expect(state.results.selectedIndex).toBe(1);
      expect(state.results.pageSize).toBe(20);
    });
  });

  describe('RESULTS_LOADED', () => {
    it('pone status=success, fija hits/total, resetea selectedIndex=0 y no toca page ni pageSize', () => {
      const initial = makeState({
        results: {
          status: 'loading',
          hits: [],
          total: 0,
          page: 2,
          selectedIndex: 3,
          pageSize: 20,
        },
      });

      const state = appReducer(initial, { type: 'RESULTS_LOADED', hits: [hit0, hit1, hit2], total: 3 });

      expect(state.results.status).toBe('success');
      expect(state.results.hits).toEqual([hit0, hit1, hit2]);
      expect(state.results.total).toBe(3);
      expect(state.results.selectedIndex).toBe(0);
      expect(state.results.page).toBe(2);
      expect(state.results.pageSize).toBe(20);
    });
  });

  describe('RESULTS_ERROR', () => {
    it('pone status=error, guarda el mensaje y no toca hits, total, page, selectedIndex ni pageSize', () => {
      const initial = makeState({
        results: {
          status: 'loading',
          hits: [hit0],
          total: 1,
          page: 0,
          selectedIndex: 0,
          pageSize: 20,
        },
      });

      const state = appReducer(initial, { type: 'RESULTS_ERROR', error: 'boom' });

      expect(state.results.status).toBe('error');
      expect(state.results.error).toBe('boom');
      expect(state.results.hits).toEqual([hit0]);
      expect(state.results.total).toBe(1);
      expect(state.results.page).toBe(0);
      expect(state.results.selectedIndex).toBe(0);
      expect(state.results.pageSize).toBe(20);
    });
  });

  describe('RESULTS_OPEN_DETAIL / RESULTS_CLOSE_DETAIL', () => {
    it('con hit existente en selectedIndex pone focusedPanel=detail y selectedDetailHit al hit', () => {
      const initial = makeState({
        focusedPanel: 'results',
        results: { hits: [hit0, hit1], selectedIndex: 1 },
      });

      const state = appReducer(initial, { type: 'RESULTS_OPEN_DETAIL' });

      expect(state.focusedPanel).toBe('detail');
      expect(state.selectedDetailHit).toEqual(hit1);
    });

    it('con hits.length===0 es no-op (no cambia focusedPanel)', () => {
      const initial = makeState({ focusedPanel: 'results', results: { hits: [], selectedIndex: 0 } });
      const state = appReducer(initial, { type: 'RESULTS_OPEN_DETAIL' });

      expect(state.focusedPanel).toBe('results');
      expect(state.selectedDetailHit).toBeNull();
    });

    it('RESULTS_CLOSE_DETAIL vuelve focusedPanel=results y limpia selectedDetailHit', () => {
      const initial = makeState({ focusedPanel: 'detail', selectedDetailHit: hit0 });
      const state = appReducer(initial, { type: 'RESULTS_CLOSE_DETAIL' });

      expect(state.focusedPanel).toBe('results');
      expect(state.selectedDetailHit).toBeNull();
    });
  });
});
