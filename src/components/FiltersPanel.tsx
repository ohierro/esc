import { Box, Text } from 'ink';
import type { FiltersState } from '../state/appState';

export interface FiltersPanelProps {
  filters: FiltersState;
  isFocused: boolean;
}

const EDIT_LABELS: Record<Exclude<FiltersState['editingField'], null>, string> = {
  query: 'Texto',
  dateFrom: 'Rango (desde)',
  dateTo: 'Rango (hasta)',
  termAdd: 'Campos',
};

/**
 * Puramente presentacional: sin useInput, sin dispatch, sin callbacks, sin estado propio.
 * Toda la logica de teclado vive en handleKey (T10) y toda la de estado en appReducer (T9).
 */
export function FiltersPanel({ filters, isFocused }: FiltersPanelProps) {
  const { queryText, dateRange, termFilters, editingField, draft, focusedRow, validationError } = filters;

  const textLine = `Texto: ${queryText === '' ? '(vacío)' : queryText}`;
  const rangeLine = `Rango: ${dateRange.from === '' ? '*' : dateRange.from} -> ${
    dateRange.to === '' ? '*' : dateRange.to
  }`;
  const termsLine = `Campos: ${
    termFilters.length === 0 ? '(ninguno)' : termFilters.map((t) => `${t.field}=${t.value}`).join(', ')
  }`;

  const rows: Array<{ row: 0 | 1 | 2; text: string }> = [
    { row: 0, text: textLine },
    { row: 1, text: rangeLine },
    { row: 2, text: termsLine },
  ];

  return (
    <Box flexDirection="column" borderStyle="round" borderColor={isFocused ? 'cyan' : 'gray'} width="100%" height="100%">
      <Text bold>Filtros</Text>
      {rows.map(({ row, text }) => (
        <Text key={row}>
          {isFocused && focusedRow === row ? '> ' : '  '}
          {text}
        </Text>
      ))}
      {editingField !== null && (
        <Text>
          Editando {EDIT_LABELS[editingField]}: {draft}
        </Text>
      )}
      {validationError !== null && <Text color="red">{validationError}</Text>}
    </Box>
  );
}
