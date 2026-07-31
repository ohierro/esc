import { describe, expect, it, vi } from 'vitest';
import { errors as esErrors } from '@elastic/elasticsearch';
import { catIndicesResponseFixture } from './__fixtures__/catIndicesResponse';
import { searchResponseFixture } from './__fixtures__/searchResponse';
import { EsConnectionError, EsQueryError } from './errors';
import type { EsRawClient } from './RealEsClient';
import { RealEsClient } from './RealEsClient';
import type { SearchParams } from './types';

describe('RealEsClient', () => {
  describe('listIndices', () => {
    it('con cat.indices resolviendo un fixture de 2 filas, resuelve exactamente los 2 IndexInfo mapeados', async () => {
      const catIndices = vi.fn().mockResolvedValue(catIndicesResponseFixture);
      const client: EsRawClient = { cat: { indices: catIndices }, search: vi.fn() };
      const realEsClient = new RealEsClient(client, '@timestamp');

      const result = await realEsClient.listIndices();

      expect(result).toEqual([
        { name: 'logs', docsCount: 120, health: 'green' },
        { name: 'metrics', docsCount: 58, health: 'yellow' },
      ]);
      expect(catIndices).toHaveBeenCalledWith({ format: 'json' });
    });
  });

  describe('search', () => {
    it('con search resolviendo un fixture de 3 hits y total.value=3, devuelve 3 EsHit mapeados y total 3', async () => {
      const search = vi.fn().mockResolvedValue(searchResponseFixture);
      const client: EsRawClient = { cat: { indices: vi.fn() }, search };
      const realEsClient = new RealEsClient(client, '@timestamp');

      const result = await realEsClient.search({ index: 'logs', from: 0, size: 20 });

      expect(result.total).toBe(3);
      expect(result.hits).toHaveLength(3);
      expect(result.hits[0]).toEqual({ id: '1', index: 'logs', score: 1.2, source: { message: 'a' } });
      expect(result.hits[2]).toEqual({ id: '3', index: 'logs', score: null, source: { message: 'c' } });
    });

    it('con search rechazando con errors.ConnectionError, rechaza con instancia de EsConnectionError', async () => {
      const search = vi.fn().mockRejectedValue(new esErrors.ConnectionError('boom'));
      const client: EsRawClient = { cat: { indices: vi.fn() }, search };
      const realEsClient = new RealEsClient(client, '@timestamp');

      await expect(realEsClient.search({ index: 'logs', from: 0, size: 20 })).rejects.toBeInstanceOf(
        EsConnectionError,
      );
    });

    it('con search rechazando con un Error generico, rechaza con EsQueryError cuyo mensaje incluye el original', async () => {
      const search = vi.fn().mockRejectedValue(new Error('index_not_found_exception'));
      const client: EsRawClient = { cat: { indices: vi.fn() }, search };
      const realEsClient = new RealEsClient(client, '@timestamp');

      const promise = realEsClient.search({ index: 'logs', from: 0, size: 20 });

      await expect(promise).rejects.toBeInstanceOf(EsQueryError);
      await expect(promise).rejects.toMatchObject({ message: expect.stringContaining('index_not_found_exception') });
    });

    it('con queryText, dateRange y 2 termFilters, el body pasado al mock contiene bool.must con 1+1+2 clausulas', async () => {
      const search = vi.fn().mockResolvedValue({ hits: { hits: [], total: { value: 0 } } });
      const client: EsRawClient = { cat: { indices: vi.fn() }, search };
      const realEsClient = new RealEsClient(client, '@timestamp');

      const params: SearchParams = {
        index: 'logs',
        queryText: 'error',
        dateRange: { field: '@timestamp', from: 'now-15m' },
        termFilters: [
          { field: 'level', value: 'ERROR' },
          { field: 'service', value: 'api' },
        ],
        from: 0,
        size: 20,
      };

      await realEsClient.search(params);

      expect(search).toHaveBeenCalledTimes(1);
      const body = search.mock.calls[0][0] as {
        query: { bool: { must: Array<Record<string, unknown>> } };
      };
      const must = body.query.bool.must;

      expect(must.filter((clause) => 'simple_query_string' in clause)).toHaveLength(1);
      expect(must.filter((clause) => 'range' in clause)).toHaveLength(1);
      expect(must.filter((clause) => 'term' in clause)).toHaveLength(2);
    });
  });
});
