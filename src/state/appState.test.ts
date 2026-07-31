import { describe, expect, it } from 'vitest';
import { createInitialState } from './appState';

describe('createInitialState', () => {
  it('(20) devuelve results.pageSize=20, results.hits vacio, results.status=idle, indices.items vacio, indices.status=idle, focusedPanel=indices', () => {
    const state = createInitialState(20);

    expect(state.results.pageSize).toBe(20);
    expect(state.results.hits).toEqual([]);
    expect(state.results.status).toBe('idle');
    expect(state.indices.items).toEqual([]);
    expect(state.indices.status).toBe('idle');
    expect(state.focusedPanel).toBe('indices');
  });

  it('puebla results.pageSize a partir del argumento recibido, no de un valor fijo', () => {
    // Distinto de 20 a proposito: si la implementacion hardcodea pageSize, este test lo detecta.
    const state = createInitialState(50);

    expect(state.results.pageSize).toBe(50);
  });

  it('dispone el resto de campos en sus valores por defecto', () => {
    const state = createInitialState(20);

    expect(state.selectedIndexName).toBeNull();
    expect(state.selectedDetailHit).toBeNull();
    expect(state.indices.selectedIndex).toBe(0);
    expect(state.indices.error).toBeNull();
    expect(state.filters).toEqual({
      queryText: '',
      dateRange: { from: '', to: '' },
      termFilters: [],
      editingField: null,
      draft: '',
      focusedRow: 0,
      validationError: null,
    });
    expect(state.results.total).toBe(0);
    expect(state.results.page).toBe(0);
    expect(state.results.selectedIndex).toBe(0);
    expect(state.results.error).toBeNull();
  });

  it('dos llamadas con el mismo pageSize devuelven objetos distintos (sin compartir referencias mutables)', () => {
    const first = createInitialState(20);
    const second = createInitialState(20);

    expect(first).toEqual(second);
    expect(first).not.toBe(second);
    expect(first.filters).not.toBe(second.filters);
    expect(first.indices.items).not.toBe(second.indices.items);
  });
});
