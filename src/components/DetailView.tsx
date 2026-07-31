import { Box, Text } from 'ink';
import { truncateLines } from '../domain/truncateLines';
import type { EsHit } from '../es/types';

export interface DetailViewProps {
  hit: EsHit;
  maxLines: number;
}

/**
 * Puramente presentacional: sin useInput, sin dispatch, sin callbacks, sin estado propio.
 * Usa truncateLines (T8) para recortar el JSON del documento.
 */
export function DetailView({ hit, maxLines }: DetailViewProps) {
  const body = truncateLines(JSON.stringify(hit.source, null, 2), maxLines);

  return (
    <Box flexDirection="column" borderStyle="round" width="100%" height="100%">
      <Text bold>
        Detalle de {hit.id} (índice: {hit.index})
      </Text>
      <Text>{body}</Text>
    </Box>
  );
}
