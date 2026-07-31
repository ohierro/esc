import { describe, expect, it } from 'vitest';
import type { EsClient, IndexInfo, SearchResult } from './types';

describe('EsClient (contrato de tipos)', () => {
  it('un objeto literal con metodos dummy implementa EsClient sin errores de tipos', () => {
    const dummy: EsClient = {
      listIndices(): Promise<IndexInfo[]> {
        return Promise.resolve([]);
      },
      search(): Promise<SearchResult> {
        return Promise.resolve({ hits: [], total: 0 });
      },
    };

    expect(typeof dummy.listIndices).toBe('function');
    expect(typeof dummy.search).toBe('function');
  });
});
