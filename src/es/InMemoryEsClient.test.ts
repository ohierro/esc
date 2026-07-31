import { describe, expect, it } from 'vitest';
import { EsConnectionError } from './errors';
import { InMemoryEsClient } from './InMemoryEsClient';

const FIXED_NOW = (): Date => new Date('2026-07-31T12:00:00Z');

describe('InMemoryEsClient', () => {
  describe('listIndices', () => {
    it('dados 3 indices, resuelve un array de 3 IndexInfo en orden alfabetico con docsCount/health configurados', async () => {
      const client = new InMemoryEsClient({
        indices: {
          zebra: { docsCount: 3, health: 'green' },
          alpha: { docsCount: 10, health: 'yellow' },
          middle: { docsCount: 0, health: 'red' },
        },
        documents: {},
        now: FIXED_NOW,
      });

      const result = await client.listIndices();

      expect(result).toEqual([
        { name: 'alpha', docsCount: 10, health: 'yellow' },
        { name: 'middle', docsCount: 0, health: 'red' },
        { name: 'zebra', docsCount: 3, health: 'green' },
      ]);
    });
  });

  describe('search - queryText', () => {
    it('con 5 documentos en "logs" y queryText:"error" devuelve solo coincidencias case-insensitive, total = num. coincidencias', async () => {
      const client = new InMemoryEsClient({
        indices: {},
        documents: {
          logs: [
            { message: 'an ERROR occurred' },
            { message: 'all good' },
            { message: 'Error: timeout' },
            { message: 'still fine' },
            { message: 'unexpected error here' },
          ],
        },
        now: FIXED_NOW,
      });

      const result = await client.search({ index: 'logs', queryText: 'error', from: 0, size: 20 });

      expect(result.total).toBe(3);
      expect(result.hits).toHaveLength(3);
    });
  });

  describe('search - dateRange', () => {
    it('con dateRange from:"now-15m" devuelve solo docs con @timestamp >= 2026-07-31T11:45:00Z', async () => {
      const client = new InMemoryEsClient({
        indices: {},
        documents: {
          logs: [
            { '@timestamp': '2026-07-31T11:30:00Z' },
            { '@timestamp': '2026-07-31T11:45:00Z' },
            { '@timestamp': '2026-07-31T11:50:00Z' },
            { '@timestamp': '2026-07-31T12:00:00Z' },
          ],
        },
        now: FIXED_NOW,
      });

      const result = await client.search({
        index: 'logs',
        dateRange: { field: '@timestamp', from: 'now-15m' },
        from: 0,
        size: 20,
      });

      expect(result.total).toBe(3);
      expect(result.hits.map((hit) => hit.source['@timestamp'])).toEqual([
        '2026-07-31T11:45:00Z',
        '2026-07-31T11:50:00Z',
        '2026-07-31T12:00:00Z',
      ]);
    });
  });

  describe('search - termFilters', () => {
    it('con 2 termFilters devuelve solo docs que cumplen ambas condiciones (AND)', async () => {
      const client = new InMemoryEsClient({
        indices: {},
        documents: {
          logs: [
            { level: 'ERROR', service: 'api' },
            { level: 'ERROR', service: 'web' },
            { level: 'INFO', service: 'api' },
            { level: 'ERROR', service: 'api', extra: true },
          ],
        },
        now: FIXED_NOW,
      });

      const result = await client.search({
        index: 'logs',
        termFilters: [
          { field: 'level', value: 'ERROR' },
          { field: 'service', value: 'api' },
        ],
        from: 0,
        size: 20,
      });

      expect(result.total).toBe(2);
      expect(result.hits.every((hit) => hit.source.level === 'ERROR' && hit.source.service === 'api')).toBe(true);
    });
  });

  describe('search - paginacion', () => {
    it('con total=45, from=40, size=20 devuelve exactamente los ultimos 5 documentos y total 45', async () => {
      const docs = Array.from({ length: 45 }, (_, i) => ({ n: i }));
      const client = new InMemoryEsClient({
        indices: {},
        documents: { logs: docs },
        now: FIXED_NOW,
      });

      const result = await client.search({ index: 'logs', from: 40, size: 20 });

      expect(result.total).toBe(45);
      expect(result.hits).toHaveLength(5);
      expect(result.hits.map((hit) => hit.source.n)).toEqual([40, 41, 42, 43, 44]);
    });
  });

  describe('search - sin coincidencias', () => {
    it('una query sin coincidencias devuelve hits vacio y total 0, sin lanzar', async () => {
      const client = new InMemoryEsClient({
        indices: {},
        documents: { logs: [{ message: 'todo bien' }] },
        now: FIXED_NOW,
      });

      const result = await client.search({ index: 'logs', queryText: 'no-existe-jamas', from: 0, size: 20 });

      expect(result.hits).toEqual([]);
      expect(result.total).toBe(0);
    });
  });

  describe('failConnection', () => {
    it('con failConnection:true, listIndices() y search(...) rechazan ambos con EsConnectionError', async () => {
      const client = new InMemoryEsClient({
        indices: { logs: { docsCount: 1, health: 'green' } },
        documents: { logs: [{ a: 1 }] },
        now: FIXED_NOW,
        failConnection: true,
      });

      await expect(client.listIndices()).rejects.toBeInstanceOf(EsConnectionError);
      await expect(client.search({ index: 'logs', from: 0, size: 20 })).rejects.toBeInstanceOf(EsConnectionError);
    });

    it('el mensaje de error usa el literal acentuado "conexión simulada caída"', async () => {
      const client = new InMemoryEsClient({
        indices: {},
        documents: {},
        now: FIXED_NOW,
        failConnection: true,
      });

      await expect(client.listIndices()).rejects.toThrow('InMemoryEsClient: conexión simulada caída');
    });
  });
});
