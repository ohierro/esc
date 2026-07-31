import { Box, Text } from 'ink';
import { computePagination } from '../domain/computePagination';
import { summarizeHit } from '../domain/summarizeHit';
import type { ResultsState } from '../state/appState';

export interface ResultsPanelProps {
  results: ResultsState;
  isFocused: boolean;
  maxRows: number;
}

const SUMMARY_MAX_WIDTH = 60;

/**
 * Puramente presentacional: sin useInput, sin dispatch, sin callbacks, sin estado propio.
 * pageSize se lee de results.pageSize (no llega como prop suelto). Usa computePagination (T7)
 * para la cabecera y summarizeHit (T8) por fila.
 */
export function ResultsPanel({ results, isFocused, maxRows }: ResultsPanelProps) {
  const { hits, total, page, selectedIndex, status, error, pageSize } = results;

  return (
    <Box flexDirection="column" borderStyle="round" borderColor={isFocused ? 'cyan' : 'gray'} width="100%" height="100%">
      <Text bold>Resultados</Text>
      {status === 'loading' && <Text>Cargando resultados...</Text>}
      {status === 'error' && (
        <>
          <Text color="red">Error: {error}</Text>
          <Text>r para reintentar</Text>
        </>
      )}
      {status === 'success' && total === 0 && hits.length === 0 && (
        <Text>Sin resultados para estos filtros</Text>
      )}
      {status === 'success' && total > 0 && (
        <>
          <Text>
            {(() => {
              const { totalPages } = computePagination(total, pageSize, page);
              return `Página ${page + 1}/${totalPages} · ${total} resultados`;
            })()}
          </Text>
          {hits.slice(0, maxRows).map((hit, index) => (
            <Text key={hit.id}>
              {index === selectedIndex ? '> ' : '  '}
              {hit.id} {summarizeHit(hit.source, SUMMARY_MAX_WIDTH)}
            </Text>
          ))}
        </>
      )}
    </Box>
  );
}
