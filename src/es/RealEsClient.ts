import { errors as esErrors } from '@elastic/elasticsearch';
import { EsConnectionError, EsQueryError } from './errors';
import type { EsClient, EsHit, IndexInfo, SearchParams, SearchResult } from './types';

/**
 * Subconjunto minimo del Client oficial de @elastic/elasticsearch que RealEsClient necesita.
 * Se define de forma independiente (en vez de `Pick<Client, 'cat' | 'search'>`) para no acoplar
 * este modulo a los tipos generados, muy anidados, del cliente oficial; el Client real satisface
 * esta forma estructuralmente.
 */
export interface EsCatIndicesRow {
  index?: string;
  health?: string;
  'docs.count'?: string | null;
}

export interface EsSearchHitRaw {
  _id?: string;
  _index?: string;
  _score?: number | null;
  _source?: Record<string, unknown>;
}

export interface EsSearchResponseRaw {
  hits: {
    hits: EsSearchHitRaw[];
    total?: { value: number; relation?: string } | number;
  };
}

export interface EsRawClient {
  cat: {
    indices(params: { format: 'json' }): Promise<EsCatIndicesRow[]>;
  };
  search(params: Record<string, unknown>): Promise<EsSearchResponseRaw>;
}

function healthOf(value: string | undefined): IndexInfo['health'] {
  if (value === 'green' || value === 'yellow' || value === 'red') return value;
  return 'unknown';
}

function toEsError(error: unknown): EsConnectionError | EsQueryError {
  if (
    error instanceof esErrors.ConnectionError ||
    error instanceof esErrors.TimeoutError ||
    error instanceof esErrors.NoLivingConnectionsError
  ) {
    return new EsConnectionError(error.message);
  }

  const message = error instanceof Error ? error.message : String(error);
  return new EsQueryError(message);
}

/** Implementacion de EsClient sobre @elastic/elasticsearch. No conoce credenciales ni requestTimeoutMs (T5). */
export class RealEsClient implements EsClient {
  constructor(
    private readonly client: EsRawClient,
    private readonly defaultDateField: string,
  ) {}

  async listIndices(): Promise<IndexInfo[]> {
    try {
      const rows = await this.client.cat.indices({ format: 'json' });
      return rows.map((row) => ({
        name: row.index ?? '',
        docsCount: Number(row['docs.count'] ?? 0),
        health: healthOf(row.health),
      }));
    } catch (error) {
      throw toEsError(error);
    }
  }

  async search(params: SearchParams): Promise<SearchResult> {
    try {
      const body = this.buildRequestBody(params);
      const response = await this.client.search(body);

      const hits: EsHit[] = response.hits.hits.map((hit) => ({
        id: hit._id ?? '',
        index: hit._index ?? params.index,
        score: hit._score ?? null,
        source: hit._source ?? {},
      }));

      const total =
        typeof response.hits.total === 'number' ? response.hits.total : (response.hits.total?.value ?? 0);

      return { hits, total };
    } catch (error) {
      throw toEsError(error);
    }
  }

  private buildRequestBody(params: SearchParams): Record<string, unknown> {
    const must: Record<string, unknown>[] = [];

    if (params.queryText !== undefined) {
      must.push({ simple_query_string: { query: params.queryText } });
    }

    if (params.dateRange !== undefined) {
      const range: Record<string, string> = {};
      if (params.dateRange.from !== undefined) range.gte = params.dateRange.from;
      if (params.dateRange.to !== undefined) range.lte = params.dateRange.to;
      must.push({ range: { [params.dateRange.field]: range } });
    }

    for (const filter of params.termFilters ?? []) {
      must.push({ term: { [filter.field]: filter.value } });
    }

    return {
      index: params.index,
      from: params.from,
      size: params.size,
      query: { bool: { must } },
    };
  }
}
