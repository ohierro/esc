import { Box, Text } from 'ink';
import type { IndexInfo } from '../es/types';
import type { Status } from '../state/appState';

export interface IndicesPanelProps {
  items: IndexInfo[];
  selectedIndex: number;
  status: Status;
  error: string | null;
  isFocused: boolean;
}

/**
 * Puramente presentacional: sin useInput, sin dispatch, sin callbacks, sin estado propio.
 * Toda la logica de teclado vive en handleKey (T10) y toda la de estado en appReducer (T9).
 */
export function IndicesPanel({ items, selectedIndex, status, error, isFocused }: IndicesPanelProps) {
  return (
    <Box flexDirection="column" borderStyle="round" borderColor={isFocused ? 'cyan' : 'gray'} width="100%" height="100%">
      <Text bold>Índices</Text>
      {status === 'loading' && <Text>Cargando índices...</Text>}
      {status === 'error' && (
        <>
          <Text color="red">Error: {error}</Text>
          <Text>r para reintentar</Text>
        </>
      )}
      {status === 'success' && items.length === 0 && <Text>No hay índices disponibles</Text>}
      {status === 'success' &&
        items.length > 0 &&
        items.map((item, index) => {
          const isSelected = index === selectedIndex;
          return (
            <Text key={item.name}>
              {isSelected ? '> ' : '  '}
              {item.name} ({item.docsCount} docs, {item.health})
            </Text>
          );
        })}
    </Box>
  );
}
