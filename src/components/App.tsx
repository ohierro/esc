import { useEffect, useReducer } from 'react';
import { Box, useApp, useInput } from 'ink';
import { computeLayout } from '../layout/computeLayout';
import { computePagination } from '../domain/computePagination';
import { buildSearchParams } from '../domain/buildSearchParams';
import { appReducer } from '../state/appReducer';
import { createInitialState } from '../state/appState';
import type { AppState } from '../state/appState';
import { handleKey } from '../input/handleKey';
import type { EsClient } from '../es/types';
import { IndicesPanel } from './IndicesPanel';
import { FiltersPanel } from './FiltersPanel';
import { ResultsPanel } from './ResultsPanel';
import { DetailView } from './DetailView';

export interface TerminalSize {
  columns: number;
  rows: number;
}

export interface AppProps {
  /** Tamano de terminal, prop obligatoria: nadie lee process.stdout aqui (eso es T17). */
  terminalSize: TerminalSize;
  /**
   * Estado inicial opcional (util para tests deterministas). Si no se pasa, se usa
   * createInitialState(20) como default de conveniencia; en produccion el pageSize real entra
   * desde AppConfig via T17, que construye explicitamente initialState = createInitialState(config.pageSize).
   */
  initialState?: AppState;
  /** Cliente ES inyectado (T16): App no conoce RealEsClient/InMemoryEsClient, solo la interfaz. */
  esClient: EsClient;
  /** Campo de fecha fijo por configuracion, usado por buildSearchParams (T8) para dateRange. */
  defaultDateField: string;
}

/** Extrae un mensaje de error legible de cualquier rechazo (Error o no). */
function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * App shell (T15) + efectos de datos (T16): composicion, layout, teclado y carga real via
 * EsClient. Un unico useInput delega toda la interpretacion de teclado en handleKey (T10) y
 * despacha la accion resultante, o llama a useApp().exit() cuando handleKey devuelve 'QUIT'.
 */
export function App({ terminalSize, initialState, esClient, defaultDateField }: AppProps) {
  const [state, dispatch] = useReducer(appReducer, initialState ?? createInitialState(20));
  const { exit } = useApp();

  useInput((input, key) => {
    const action = handleKey(state, input, key);

    if (action === 'QUIT') {
      exit();
      return;
    }

    if (action !== null) {
      dispatch(action);
    }
  });

  // (a) Al montar: carga de indices. El flag `cancelled`, fijado en el cleanup, evita despachar
  // sobre un componente ya desmontado y evita que una respuesta obsoleta (si esClient cambiara)
  // pise un estado mas reciente.
  useEffect(() => {
    let cancelled = false;

    dispatch({ type: 'INDICES_LOADING' });
    esClient.listIndices().then(
      (items) => {
        if (!cancelled) dispatch({ type: 'INDICES_LOADED', items });
      },
      (error: unknown) => {
        if (!cancelled) dispatch({ type: 'INDICES_ERROR', error: errorMessage(error) });
      },
    );

    return () => {
      cancelled = true;
    };
  }, [esClient]);

  // (b) Cuando cambian selectedIndexName, los filtros COMPROMETIDOS (queryText, dateRange.from/to,
  // termFilters - nunca editingField/draft, que cambian en cada tecla mientras se edita) o
  // results.page: recarga resultados. El array de dependencias es deliberadamente estos campos
  // sueltos y no el objeto `filters` completo, para no disparar el efecto en cada pulsacion.
  const { queryText, dateRange, termFilters } = state.filters;
  useEffect(() => {
    if (state.selectedIndexName === null) return;

    let cancelled = false;
    const indexName = state.selectedIndexName;

    dispatch({ type: 'RESULTS_LOADING' });

    const pagination = computePagination(state.results.total, state.results.pageSize, state.results.page);
    const params = buildSearchParams(
      { queryText, dateRange, termFilters },
      indexName,
      { from: pagination.from, size: pagination.size },
      defaultDateField,
    );

    esClient.search(params).then(
      (result) => {
        if (!cancelled) dispatch({ type: 'RESULTS_LOADED', hits: result.hits, total: result.total });
      },
      (error: unknown) => {
        if (!cancelled) dispatch({ type: 'RESULTS_ERROR', error: errorMessage(error) });
      },
    );

    return () => {
      cancelled = true;
    };
    // results.total/results.pageSize se leen solo para calcular `from` (via computePagination) y
    // se excluyen a proposito de las dependencias: son datos derivados de la propia respuesta que
    // este efecto produce (RESULTS_LOADED fija un total nuevo), asi que incluirlos provocaria un
    // bucle de recargas infinito cada vez que llega una respuesta. dateRange se referencia como
    // objeto completo (no solo .from/.to sueltos) para que la comparacion de dependencias de React
    // coincida exactamente con lo que usa el cuerpo del efecto.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.selectedIndexName, queryText, dateRange, termFilters, state.results.page, esClient, defaultDateField]);

  const layout = computeLayout(terminalSize.columns, terminalSize.rows);

  if (state.focusedPanel === 'detail' && state.selectedDetailHit !== null) {
    return (
      <Box flexDirection="column" width={terminalSize.columns} height={terminalSize.rows}>
        <DetailView hit={state.selectedDetailHit} maxLines={Math.max(1, terminalSize.rows - 4)} />
      </Box>
    );
  }

  return (
    <Box flexDirection="column" width={terminalSize.columns} height={terminalSize.rows}>
      <Box height={layout.topRowHeight}>
        <Box width={layout.filtersWidth}>
          <FiltersPanel filters={state.filters} isFocused={state.focusedPanel === 'filters'} />
        </Box>
        <Box width={layout.indicesWidth}>
          <IndicesPanel
            items={state.indices.items}
            selectedIndex={state.indices.selectedIndex}
            status={state.indices.status}
            error={state.indices.error}
            isFocused={state.focusedPanel === 'indices'}
          />
        </Box>
      </Box>
      <Box height={layout.resultsHeight}>
        <ResultsPanel
          results={state.results}
          isFocused={state.focusedPanel === 'results'}
          maxRows={Math.max(1, layout.resultsHeight - 3)}
        />
      </Box>
    </Box>
  );
}
