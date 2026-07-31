import type { AppAction, AppState } from '../state/appState';

/**
 * Subconjunto de ink.Key que handleKey necesita. Se define localmente (en vez de importar el
 * tipo de 'ink') para que esta capa de logica pura no dependa de la libreria de UI ni de sus
 * tipos: los tests construyen objetos planos que implementan esta forma.
 */
export interface KeyInput {
  upArrow?: boolean;
  downArrow?: boolean;
  leftArrow?: boolean;
  rightArrow?: boolean;
  pageDown?: boolean;
  pageUp?: boolean;
  return?: boolean;
  escape?: boolean;
  ctrl?: boolean;
  shift?: boolean;
  meta?: boolean;
  tab?: boolean;
  backspace?: boolean;
  delete?: boolean;
}

function focusedRowToField(focusedRow: 0 | 1 | 2): 'query' | 'dateFrom' | 'termAdd' {
  if (focusedRow === 0) return 'query';
  if (focusedRow === 1) return 'dateFrom';
  return 'termAdd';
}

const NAVIGATION_KEYS: Array<keyof KeyInput> = [
  'tab',
  'upArrow',
  'downArrow',
  'leftArrow',
  'rightArrow',
  'pageUp',
  'pageDown',
];

function isNavigationKey(key: KeyInput): boolean {
  return NAVIGATION_KEYS.some((name) => key[name] === true);
}

/**
 * Traduce el mapa de teclas (docs/PLAN.md) a una AppAction, 'QUIT', o null. Centraliza toda la
 * interpretacion de teclado: los paneles de Ink no llevan useInput propio.
 */
export function handleKey(state: AppState, input: string, key: KeyInput): AppAction | 'QUIT' | null {
  // Ctrl+C sale en cualquier estado, incluso en modo edicion.
  if (key.ctrl === true && input === 'c') {
    return 'QUIT';
  }

  const { editingField } = state.filters;

  // Regla de exclusividad de modo edicion: Tab/flechas/PageUp/PageDown quedan ignoradas;
  // solo se procesa texto/backspace/Enter/Esc.
  if (editingField !== null) {
    if (isNavigationKey(key)) {
      return null;
    }
    if (key.return === true) {
      return { type: 'FILTERS_COMMIT_EDIT' };
    }
    if (key.escape === true) {
      return { type: 'FILTERS_CANCEL_EDIT' };
    }
    if (key.backspace === true || key.delete === true) {
      return { type: 'FILTERS_UPDATE_DRAFT', value: state.filters.draft.slice(0, -1) };
    }
    if (input.length > 0) {
      return { type: 'FILTERS_UPDATE_DRAFT', value: state.filters.draft + input };
    }
    return null;
  }

  // El panel de detalle es un modo aparte: solo Esc hace algo (cierra el detalle); cualquier
  // otra tecla (incluido Tab) devuelve null y no participa del ciclo de foco general.
  if (state.focusedPanel === 'detail') {
    if (key.escape === true) {
      return { type: 'RESULTS_CLOSE_DETAIL' };
    }
    return null;
  }

  if (key.tab === true) {
    return key.shift === true ? { type: 'FOCUS_PREV_PANEL' } : { type: 'FOCUS_NEXT_PANEL' };
  }

  switch (state.focusedPanel) {
    case 'indices': {
      if (key.upArrow === true) return { type: 'INDICES_MOVE', delta: -1 };
      if (key.downArrow === true) return { type: 'INDICES_MOVE', delta: 1 };
      if (key.return === true) {
        const selected = state.indices.items[state.indices.selectedIndex];
        if (!selected) return null;
        return { type: 'SELECT_INDEX', name: selected.name };
      }
      if (input === 'r' && state.indices.status === 'error') {
        return { type: 'INDICES_LOADING' };
      }
      return null;
    }

    case 'filters': {
      if (key.upArrow === true) return { type: 'FILTERS_MOVE', delta: -1 };
      if (key.downArrow === true) return { type: 'FILTERS_MOVE', delta: 1 };
      if (key.return === true) {
        return { type: 'FILTERS_START_EDIT', field: focusedRowToField(state.filters.focusedRow) };
      }
      if (key.backspace === true && state.filters.focusedRow === 2) {
        return { type: 'FILTERS_REMOVE_LAST_TERM' };
      }
      return null;
    }

    case 'results': {
      if (key.upArrow === true) return { type: 'RESULTS_MOVE', delta: -1 };
      if (key.downArrow === true) return { type: 'RESULTS_MOVE', delta: 1 };
      if (key.pageDown === true) return { type: 'RESULTS_NEXT_PAGE' };
      if (key.pageUp === true) return { type: 'RESULTS_PREV_PAGE' };
      if (key.return === true) return { type: 'RESULTS_OPEN_DETAIL' };
      return null;
    }

    default:
      return null;
  }
}
