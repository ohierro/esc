import { describe, expect, it } from 'vitest';
import { handleKey } from './handleKey';
import type { KeyInput } from './handleKey';
import { createInitialState } from '../state/appState';
import type { AppState } from '../state/appState';
import type { EsHit, IndexInfo } from '../es/types';

type PartialState = {
  focusedPanel?: AppState['focusedPanel'];
  indices?: Partial<AppState['indices']>;
  filters?: Partial<AppState['filters']>;
  results?: Partial<AppState['results']>;
};

function makeState(overrides: PartialState = {}): AppState {
  const base = createInitialState(20);
  return {
    ...base,
    ...(overrides.focusedPanel !== undefined ? { focusedPanel: overrides.focusedPanel } : {}),
    indices: { ...base.indices, ...overrides.indices },
    filters: { ...base.filters, ...overrides.filters },
    results: { ...base.results, ...overrides.results },
  };
}

function noKey(overrides: Partial<KeyInput> = {}): KeyInput {
  return { ...overrides };
}

const indexA: IndexInfo = { name: 'alpha', docsCount: 10, health: 'green' };
const indexB: IndexInfo = { name: 'beta', docsCount: 20, health: 'yellow' };

const hit0: EsHit = { id: '0', index: 'logs', score: 1, source: { msg: 'a' } };
const hit1: EsHit = { id: '1', index: 'logs', score: 2, source: { msg: 'b' } };

describe('handleKey', () => {
  describe('pureza (no muta el estado de entrada)', () => {
    it('no muta el estado congelado y devuelve el mismo resultado en llamadas repetidas', () => {
      const state = Object.freeze(makeState({ focusedPanel: 'indices' }));
      Object.freeze(state.indices);
      Object.freeze(state.filters);
      Object.freeze(state.results);

      const key = noKey({ tab: true });
      expect(() => handleKey(state, '', key)).not.toThrow();

      const result1 = handleKey(state, '', key);
      const result2 = handleKey(state, '', key);
      expect(result1).toEqual(result2);
    });
  });

  describe('Tab / Shift+Tab', () => {
    it('key.tab=true, con cualquier panel de indices/filters/results, devuelve FOCUS_NEXT_PANEL', () => {
      for (const panel of ['indices', 'filters', 'results'] as const) {
        const result = handleKey(makeState({ focusedPanel: panel }), '', noKey({ tab: true }));
        expect(result).toEqual({ type: 'FOCUS_NEXT_PANEL' });
      }
    });

    it('key.tab=true y key.shift=true devuelve FOCUS_PREV_PANEL', () => {
      const result = handleKey(makeState({ focusedPanel: 'filters' }), '', noKey({ tab: true, shift: true }));
      expect(result).toEqual({ type: 'FOCUS_PREV_PANEL' });
    });
  });

  describe("focusedPanel='indices'", () => {
    it('key.upArrow=true da INDICES_MOVE(-1)', () => {
      const result = handleKey(makeState({ focusedPanel: 'indices' }), '', noKey({ upArrow: true }));
      expect(result).toEqual({ type: 'INDICES_MOVE', delta: -1 });
    });

    it('key.downArrow=true da INDICES_MOVE(1)', () => {
      const result = handleKey(makeState({ focusedPanel: 'indices' }), '', noKey({ downArrow: true }));
      expect(result).toEqual({ type: 'INDICES_MOVE', delta: 1 });
    });

    it('key.return=true da SELECT_INDEX con el nombre del indice seleccionado', () => {
      const state = makeState({
        focusedPanel: 'indices',
        indices: { items: [indexA, indexB], selectedIndex: 1 },
      });
      const result = handleKey(state, '', noKey({ return: true }));
      expect(result).toEqual({ type: 'SELECT_INDEX', name: 'beta' });
    });

    it("input='r' en estado error da la accion de retry de indices (INDICES_LOADING)", () => {
      const state = makeState({ focusedPanel: 'indices', indices: { status: 'error', error: 'boom' } });
      const result = handleKey(state, 'r', noKey());
      expect(result).toEqual({ type: 'INDICES_LOADING' });
    });

    it("input='r' fuera de estado error no hace nada (null)", () => {
      const state = makeState({ focusedPanel: 'indices', indices: { status: 'success' } });
      const result = handleKey(state, 'r', noKey());
      expect(result).toBeNull();
    });
  });

  describe("focusedPanel='results'", () => {
    it('key.pageDown=true da RESULTS_NEXT_PAGE', () => {
      const result = handleKey(makeState({ focusedPanel: 'results' }), '', noKey({ pageDown: true }));
      expect(result).toEqual({ type: 'RESULTS_NEXT_PAGE' });
    });

    it('key.pageUp=true da RESULTS_PREV_PAGE', () => {
      const result = handleKey(makeState({ focusedPanel: 'results' }), '', noKey({ pageUp: true }));
      expect(result).toEqual({ type: 'RESULTS_PREV_PAGE' });
    });

    it('key.return=true da RESULTS_OPEN_DETAIL', () => {
      const result = handleKey(makeState({ focusedPanel: 'results' }), '', noKey({ return: true }));
      expect(result).toEqual({ type: 'RESULTS_OPEN_DETAIL' });
    });

    it('key.upArrow=true da RESULTS_MOVE(-1)', () => {
      const result = handleKey(makeState({ focusedPanel: 'results' }), '', noKey({ upArrow: true }));
      expect(result).toEqual({ type: 'RESULTS_MOVE', delta: -1 });
    });

    it('key.downArrow=true da RESULTS_MOVE(1)', () => {
      const result = handleKey(makeState({ focusedPanel: 'results' }), '', noKey({ downArrow: true }));
      expect(result).toEqual({ type: 'RESULTS_MOVE', delta: 1 });
    });
  });

  describe("focusedPanel='detail'", () => {
    it('key.escape=true da RESULTS_CLOSE_DETAIL', () => {
      const result = handleKey(makeState({ focusedPanel: 'detail' }), '', noKey({ escape: true }));
      expect(result).toEqual({ type: 'RESULTS_CLOSE_DETAIL' });
    });

    it('cualquier otra tecla devuelve null (incluido Tab, ver nota de contradiccion en el informe)', () => {
      const state = makeState({ focusedPanel: 'detail' });
      expect(handleKey(state, '', noKey({ tab: true }))).toBeNull();
      expect(handleKey(state, '', noKey({ upArrow: true }))).toBeNull();
      expect(handleKey(state, '', noKey({ return: true }))).toBeNull();
      expect(handleKey(state, 'x', noKey())).toBeNull();
    });
  });

  describe("focusedPanel='filters' con editingField===null", () => {
    it('key.upArrow=true da FILTERS_MOVE(-1)', () => {
      const state = makeState({ focusedPanel: 'filters', filters: { focusedRow: 1 } });
      const result = handleKey(state, '', noKey({ upArrow: true }));
      expect(result).toEqual({ type: 'FILTERS_MOVE', delta: -1 });
    });

    it('key.downArrow=true da FILTERS_MOVE(1)', () => {
      const state = makeState({ focusedPanel: 'filters', filters: { focusedRow: 0 } });
      const result = handleKey(state, '', noKey({ downArrow: true }));
      expect(result).toEqual({ type: 'FILTERS_MOVE', delta: 1 });
    });

    it('key.return=true da FILTERS_START_EDIT con el campo de focusedRow: 0 -> query', () => {
      const state = makeState({ focusedPanel: 'filters', filters: { focusedRow: 0 } });
      const result = handleKey(state, '', noKey({ return: true }));
      expect(result).toEqual({ type: 'FILTERS_START_EDIT', field: 'query' });
    });

    it('key.return=true da FILTERS_START_EDIT con el campo de focusedRow: 1 -> dateFrom', () => {
      const state = makeState({ focusedPanel: 'filters', filters: { focusedRow: 1 } });
      const result = handleKey(state, '', noKey({ return: true }));
      expect(result).toEqual({ type: 'FILTERS_START_EDIT', field: 'dateFrom' });
    });

    it('key.return=true da FILTERS_START_EDIT con el campo de focusedRow: 2 -> termAdd', () => {
      const state = makeState({ focusedPanel: 'filters', filters: { focusedRow: 2 } });
      const result = handleKey(state, '', noKey({ return: true }));
      expect(result).toEqual({ type: 'FILTERS_START_EDIT', field: 'termAdd' });
    });

    it('key.backspace=true en focusedRow===2 da la accion de eliminar el ultimo termino', () => {
      const state = makeState({ focusedPanel: 'filters', filters: { focusedRow: 2 } });
      const result = handleKey(state, '', noKey({ backspace: true }));
      expect(result).toEqual({ type: 'FILTERS_REMOVE_LAST_TERM' });
    });

    it('key.backspace=true en focusedRow!==2 no hace nada (null)', () => {
      const state = makeState({ focusedPanel: 'filters', filters: { focusedRow: 0 } });
      const result = handleKey(state, '', noKey({ backspace: true }));
      expect(result).toBeNull();
    });
  });

  describe('editingField !== null (modo edicion, exclusividad sobre navegacion)', () => {
    const editingStates: Array<AppState['filters']['editingField']> = ['query', 'dateFrom', 'dateTo', 'termAdd'];

    it('Tab/flechas/PageUp/PageDown devuelven null (ignoradas), sea cual sea el panel enfocado', () => {
      for (const editingField of editingStates) {
        const state = makeState({ focusedPanel: 'filters', filters: { editingField, draft: 'x' } });
        expect(handleKey(state, '', noKey({ tab: true }))).toBeNull();
        expect(handleKey(state, '', noKey({ tab: true, shift: true }))).toBeNull();
        expect(handleKey(state, '', noKey({ upArrow: true }))).toBeNull();
        expect(handleKey(state, '', noKey({ downArrow: true }))).toBeNull();
        expect(handleKey(state, '', noKey({ pageUp: true }))).toBeNull();
        expect(handleKey(state, '', noKey({ pageDown: true }))).toBeNull();
      }
    });

    it("un caracter imprimible (input='a') da FILTERS_UPDATE_DRAFT con el draft actual + el caracter", () => {
      const state = makeState({ focusedPanel: 'filters', filters: { editingField: 'query', draft: 'hol' } });
      const result = handleKey(state, 'a', noKey());
      expect(result).toEqual({ type: 'FILTERS_UPDATE_DRAFT', value: 'hola' });
    });

    it('key.backspace=true da FILTERS_UPDATE_DRAFT con el ultimo caracter quitado', () => {
      const state = makeState({ focusedPanel: 'filters', filters: { editingField: 'query', draft: 'hola' } });
      const result = handleKey(state, '', noKey({ backspace: true }));
      expect(result).toEqual({ type: 'FILTERS_UPDATE_DRAFT', value: 'hol' });
    });

    it('key.delete=true da FILTERS_UPDATE_DRAFT con el ultimo caracter quitado', () => {
      const state = makeState({ focusedPanel: 'filters', filters: { editingField: 'termAdd', draft: 'campo=va' } });
      const result = handleKey(state, '', noKey({ delete: true }));
      expect(result).toEqual({ type: 'FILTERS_UPDATE_DRAFT', value: 'campo=v' });
    });

    it('key.return=true da FILTERS_COMMIT_EDIT', () => {
      const state = makeState({ focusedPanel: 'filters', filters: { editingField: 'query', draft: 'x' } });
      const result = handleKey(state, '', noKey({ return: true }));
      expect(result).toEqual({ type: 'FILTERS_COMMIT_EDIT' });
    });

    it('key.escape=true da FILTERS_CANCEL_EDIT', () => {
      const state = makeState({ focusedPanel: 'filters', filters: { editingField: 'query', draft: 'x' } });
      const result = handleKey(state, '', noKey({ escape: true }));
      expect(result).toEqual({ type: 'FILTERS_CANCEL_EDIT' });
    });
  });

  describe('Ctrl+C', () => {
    it("devuelve 'QUIT' con focusedPanel='indices'", () => {
      const result = handleKey(makeState({ focusedPanel: 'indices' }), 'c', noKey({ ctrl: true }));
      expect(result).toBe('QUIT');
    });

    it("devuelve 'QUIT' con focusedPanel='detail'", () => {
      const result = handleKey(makeState({ focusedPanel: 'detail' }), 'c', noKey({ ctrl: true }));
      expect(result).toBe('QUIT');
    });

    it("devuelve 'QUIT' incluso en modo edicion (editingField!==null)", () => {
      const state = makeState({ focusedPanel: 'filters', filters: { editingField: 'termAdd', draft: 'x' } });
      const result = handleKey(state, 'c', noKey({ ctrl: true }));
      expect(result).toBe('QUIT');
    });
  });

  describe('combinaciones no contempladas', () => {
    it('devuelve null cuando no hay ninguna tecla activa ni input', () => {
      const result = handleKey(makeState({ focusedPanel: 'indices' }), '', noKey());
      expect(result).toBeNull();
    });

    it('devuelve null para una tecla sin efecto definido en el panel actual (p.ej. pageDown en indices)', () => {
      const result = handleKey(makeState({ focusedPanel: 'indices' }), '', noKey({ pageDown: true }));
      expect(result).toBeNull();
    });

    it('devuelve null para RESULTS_OPEN_DETAIL cuando aun no hay hits y se pulsa cualquier tecla no contemplada', () => {
      const state = makeState({ focusedPanel: 'results', results: { hits: [hit0, hit1] } });
      const result = handleKey(state, '', noKey({ leftArrow: true }));
      expect(result).toBeNull();
    });
  });
});
