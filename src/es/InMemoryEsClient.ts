import { EsConnectionError } from './errors';
import type { EsClient, EsHit, IndexInfo, SearchParams, SearchResult } from './types';

export interface InMemoryIndexConfig {
  docsCount: number;
  health: IndexInfo['health'];
}

export interface InMemoryEsClientConfig {
  indices: Record<string, InMemoryIndexConfig>;
  documents: Record<string, Array<Record<string, unknown>>>;
  /** reloj inyectado: nunca se llama a Date.now() directamente */
  now: () => Date;
  failConnection?: boolean;
}

const DATE_MATH_PATTERN = /^now-(\d+)(m|h|d)$/;

function resolveDateBound(value: string, now: () => Date): Date {
  const match = DATE_MATH_PATTERN.exec(value);

  if (match === null) {
    return new Date(value);
  }

  const amount = Number(match[1]);
  const unit = match[2];
  const msPerUnit = unit === 'm' ? 60_000 : unit === 'h' ? 3_600_000 : 86_400_000;

  return new Date(now().getTime() - amount * msPerUnit);
}

/** Doble de test en memoria para EsClient. */
export class InMemoryEsClient implements EsClient {
  constructor(private readonly config: InMemoryEsClientConfig) {}

  listIndices(): Promise<IndexInfo[]> {
    if (this.config.failConnection === true) {
      return Promise.reject(new EsConnectionError('InMemoryEsClient: conexión simulada caída'));
    }

    const names = Object.keys(this.config.indices).sort((a, b) => a.localeCompare(b));
    const items: IndexInfo[] = names.map((name) => ({
      name,
      docsCount: this.config.indices[name].docsCount,
      health: this.config.indices[name].health,
    }));

    return Promise.resolve(items);
  }

  search(params: SearchParams): Promise<SearchResult> {
    if (this.config.failConnection === true) {
      return Promise.reject(new EsConnectionError('InMemoryEsClient: conexión simulada caída'));
    }

    const documents = this.config.documents[params.index] ?? [];
    const matches = documents.reduce<EsHit[]>((acc, doc, position) => {
      if (!this.matchesQueryText(doc, params.queryText)) return acc;
      if (!this.matchesDateRange(doc, params.dateRange)) return acc;
      if (!this.matchesTermFilters(doc, params.termFilters)) return acc;

      const rawId = doc.id;
      const id = typeof rawId === 'string' || typeof rawId === 'number' ? String(rawId) : String(position);

      acc.push({ id, index: params.index, score: null, source: doc });
      return acc;
    }, []);

    const total = matches.length;
    const hits = matches.slice(params.from, params.from + params.size);

    return Promise.resolve({ hits, total });
  }

  private matchesQueryText(doc: Record<string, unknown>, queryText: string | undefined): boolean {
    if (queryText === undefined || queryText === '') return true;
    return JSON.stringify(doc).toLowerCase().includes(queryText.toLowerCase());
  }

  private matchesDateRange(doc: Record<string, unknown>, dateRange: SearchParams['dateRange']): boolean {
    if (dateRange === undefined) return true;

    const rawValue = doc[dateRange.field];
    if (typeof rawValue !== 'string') return false;

    const docDate = new Date(rawValue);

    if (dateRange.from !== undefined) {
      const from = resolveDateBound(dateRange.from, this.config.now);
      if (docDate.getTime() < from.getTime()) return false;
    }

    if (dateRange.to !== undefined) {
      const to = resolveDateBound(dateRange.to, this.config.now);
      if (docDate.getTime() > to.getTime()) return false;
    }

    return true;
  }

  private matchesTermFilters(
    doc: Record<string, unknown>,
    termFilters: SearchParams['termFilters'],
  ): boolean {
    if (termFilters === undefined || termFilters.length === 0) return true;
    return termFilters.every((filter) => String(doc[filter.field]) === filter.value);
  }
}
